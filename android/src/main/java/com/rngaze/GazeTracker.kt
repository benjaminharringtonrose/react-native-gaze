package com.rngaze

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.Process
import android.os.SystemClock
import android.system.Os
import android.system.OsConstants
import android.util.Log
import android.util.Size
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarkerResult
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong

/**
 * Front camera (CameraX) -> MediaPipe Face Landmarker -> gaze features.
 *
 * All camera binding happens on the main thread; frames are analyzed on a
 * single background thread; results arrive on MediaPipe's thread.
 */
internal class GazeTracker(
  private val context: Context,
  private val listener: Listener,
) {
  interface Listener {
    fun onSample(sample: Sample)
    fun onError(code: String, message: String)
  }

  class Sample(
    val timestampMs: Double,
    val faceDetected: Boolean,
    val estimateX: Double,
    val estimateY: Double,
    val features: DoubleArray,
    val headYaw: Double,
    val headPitch: Double,
    val headRoll: Double,
    val leftEyeBlink: Double,
    val rightEyeBlink: Double,
    /** Milliseconds from the frame reaching the analyzer to this sample. */
    val latencyMs: Double,
  )

  /** Cumulative benchmark counters; see `NativeGazeStats` in src/NativeGaze.ts. */
  class Stats(
    val uptimeMs: Double,
    val cameraFrames: Long,
    val processedFrames: Long,
    val emittedSamples: Long,
    val faceSamples: Long,
    val cpuTimeMs: Double,
    val memoryBytes: Double,
    val backend: String,
  )

  private val cameraFrames = AtomicLong()
  private val processedFrames = AtomicLong()
  private val emittedSamples = AtomicLong()
  private val faceSamples = AtomicLong()

  /** Safe to call from any thread. */
  fun stats() = Stats(
    uptimeMs = SystemClock.uptimeMillis().toDouble(),
    cameraFrames = cameraFrames.get(),
    processedFrames = processedFrames.get(),
    emittedSamples = emittedSamples.get(),
    faceSamples = faceSamples.get(),
    cpuTimeMs = Process.getElapsedCpuTime().toDouble(),
    memoryBytes = residentBytes(),
    backend = BACKEND,
  )

  private var analysisExecutor: ExecutorService? = null
  private var cameraProvider: ProcessCameraProvider? = null
  private var landmarker: FaceLandmarker? = null

  @Volatile private var minFrameIntervalMs = 1000.0 / 30.0
  @Volatile private var lastFrameMs = 0.0
  @Volatile private var running = false

  // Dimensions of the upright, mirrored frame given to MediaPipe. Written on
  // the analysis thread before detectAsync, read in the result listener.
  @Volatile private var frameWidth = 0
  @Volatile private var frameHeight = 0

  /** Must be called on the main thread. */
  fun start(lifecycleOwner: LifecycleOwner, maxFrameRate: Double) {
    if (running) return
    running = true
    minFrameIntervalMs = 1000.0 / (if (maxFrameRate > 0) maxFrameRate else 30.0)
    lastFrameMs = 0.0

    val executor = Executors.newSingleThreadExecutor()
    analysisExecutor = executor

    // Creating the landmarker loads a ~4 MB model; keep it off the main thread.
    executor.execute {
      try {
        val created = createLandmarker()
        if (!running) {
          // stop() ran while the model was loading.
          created.close()
          return@execute
        }
        landmarker = created
      } catch (e: Exception) {
        Log.e(TAG, "Failed to create FaceLandmarker", e)
        fail("model_load_failed", e.message ?: "Failed to load the face landmarker model.")
        return@execute
      }
      ContextCompat.getMainExecutor(context).execute { bindCamera(lifecycleOwner, executor) }
    }
  }

  /** Must be called on the main thread. */
  fun stop() {
    if (!running) return
    running = false
    cameraProvider?.unbindAll()
    cameraProvider = null
    val executor = analysisExecutor
    analysisExecutor = null
    executor?.execute {
      landmarker?.close()
      landmarker = null
    }
    executor?.shutdown()
  }

  private fun fail(code: String, message: String) {
    ContextCompat.getMainExecutor(context).execute { stop() }
    listener.onError(code, message)
  }

  private fun createLandmarker(): FaceLandmarker {
    val base = BaseOptions.builder()
      .setModelAssetBuffer(loadModel())
      .setDelegate(Delegate.CPU) // keep BACKEND in sync
      .build()
    val options = FaceLandmarker.FaceLandmarkerOptions.builder()
      .setBaseOptions(base)
      .setRunningMode(RunningMode.LIVE_STREAM)
      .setNumFaces(1)
      .setOutputFaceBlendshapes(true)
      .setOutputFacialTransformationMatrixes(true)
      .setResultListener { result, _ -> handleResult(result) }
      .setErrorListener { e -> listener.onError("inference_failed", e.message ?: "Face landmarker error.") }
      .build()
    return FaceLandmarker.createFromOptions(context, options)
  }

  /**
   * Reads the bundled model into a direct buffer. Reading it ourselves (rather
   * than passing an asset path) works even when the app compresses assets,
   * which library modules cannot prevent.
   */
  private fun loadModel(): ByteBuffer {
    val bytes = context.assets.open(MODEL_ASSET).use { it.readBytes() }
    return ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder()).apply {
      put(bytes)
      rewind()
    }
  }

  private fun bindCamera(lifecycleOwner: LifecycleOwner, executor: ExecutorService) {
    if (!running) return
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      if (!running) return@addListener
      try {
        val provider = future.get()
        cameraProvider = provider

        val analysis = ImageAnalysis.Builder()
          .setResolutionSelector(
            ResolutionSelector.Builder()
              .setResolutionStrategy(
                ResolutionStrategy(
                  Size(640, 480),
                  ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
                ),
              )
              .build(),
          )
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
          .build()
        analysis.setAnalyzer(executor) { image -> analyze(image) }

        if (!provider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)) {
          fail("unsupported", "This device has no front camera.")
          return@addListener
        }
        provider.unbindAll()
        provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_FRONT_CAMERA, analysis)
      } catch (e: Exception) {
        Log.e(TAG, "Failed to bind the camera", e)
        fail("camera_failed", e.message ?: "Failed to open the front camera.")
      }
    }, ContextCompat.getMainExecutor(context))
  }

  private fun analyze(image: ImageProxy) {
    cameraFrames.incrementAndGet()
    val now = SystemClock.uptimeMillis().toDouble()
    val detector = landmarker
    // Small tolerance so a 30 fps cap on a 30 fps camera does not halve the rate.
    if (!running || detector == null || now - lastFrameMs < minFrameIntervalMs - 2.0) {
      image.close()
      return
    }
    lastFrameMs = now
    processedFrames.incrementAndGet()

    val upright: Bitmap
    try {
      val raw = image.toBitmap()
      // Rotate upright and mirror horizontally, so landmarks come back in the
      // space of a selfie preview (+x = the user's right).
      val matrix = Matrix().apply {
        postRotate(image.imageInfo.rotationDegrees.toFloat())
        postScale(-1f, 1f)
      }
      upright = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, false)
      if (upright !== raw) raw.recycle()
    } finally {
      image.close()
    }

    frameWidth = upright.width
    frameHeight = upright.height
    try {
      detector.detectAsync(BitmapImageBuilder(upright).build(), now.toLong())
    } catch (e: Exception) {
      // detectAsync throws if timestamps go backwards or the task is closed.
      Log.w(TAG, "detectAsync failed", e)
    }
  }

  private fun handleResult(result: FaceLandmarkerResult) {
    if (!running) return
    val timestamp = result.timestampMs().toDouble()
    val faces = result.faceLandmarks()
    val width = frameWidth.toDouble()
    val height = frameHeight.toDouble()
    if (faces.isEmpty() || width <= 0 || height <= 0) {
      emit(noFace(timestamp))
      return
    }

    val landmarks = faces[0]
    val n = landmarks.size
    val xs = DoubleArray(n) { landmarks[it].x() * width }
    val ys = DoubleArray(n) { landmarks[it].y() * height }

    val matrix = result.facialTransformationMatrixes().orElse(null)?.firstOrNull()
    val pose = GazeFeatures.headPose(matrix)
    val features = GazeFeatures.compute(xs, ys, width, height, pose)
    if (features == null) {
      emit(noFace(timestamp))
      return
    }

    var leftBlink = 0.0
    var rightBlink = 0.0
    result.faceBlendshapes().orElse(null)?.firstOrNull()?.forEach { category ->
      when (category.categoryName()) {
        "eyeBlinkLeft" -> leftBlink = category.score().toDouble()
        "eyeBlinkRight" -> rightBlink = category.score().toDouble()
      }
    }

    emit(
      Sample(
        timestampMs = timestamp,
        faceDetected = true,
        estimateX = features.estimateX,
        estimateY = features.estimateY,
        features = features.features,
        headYaw = pose.yaw,
        headPitch = pose.pitch,
        headRoll = pose.roll,
        leftEyeBlink = leftBlink,
        rightEyeBlink = rightBlink,
        latencyMs = latencySince(timestamp),
      ),
    )
  }

  private fun emit(sample: Sample) {
    emittedSamples.incrementAndGet()
    if (sample.faceDetected) faceSamples.incrementAndGet()
    listener.onSample(sample)
  }

  // detectAsync is given SystemClock.uptimeMillis() as the frame timestamp.
  private fun latencySince(timestampMs: Double) =
    SystemClock.uptimeMillis().toDouble() - timestampMs

  private fun noFace(timestamp: Double) = Sample(
    timestampMs = timestamp,
    faceDetected = false,
    estimateX = 0.5,
    estimateY = 0.5,
    features = DoubleArray(0),
    headYaw = 0.0,
    headPitch = 0.0,
    headRoll = 0.0,
    leftEyeBlink = 0.0,
    rightEyeBlink = 0.0,
    latencyMs = latencySince(timestamp),
  )

  companion object {
    private const val TAG = "RNGaze"
    private const val MODEL_ASSET = "face_landmarker.task"
    private const val BACKEND = "mediapipe-cpu"

    /** Resident set size from /proc/self/statm (second field, in pages). */
    private fun residentBytes(): Double =
      try {
        val pages = java.io.File("/proc/self/statm").readText().trim().split(' ')[1].toLong()
        pages.toDouble() * Os.sysconf(OsConstants._SC_PAGESIZE)
      } catch (e: Exception) {
        -1.0
      }
  }
}
