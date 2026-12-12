package com.rngaze

import android.Manifest
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.Display
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener

class RNGazeModule(reactContext: ReactApplicationContext) : NativeGazeSpec(reactContext) {

  // GazeTracker is internal, so the module listens through a private object
  // instead of implementing GazeTracker.Listener in its public API.
  private val trackerListener =
    object : GazeTracker.Listener {
      override fun onSample(sample: GazeTracker.Sample) = emitSample(sample)

      override fun onError(code: String, message: String) = emitError(code, message)
    }

  private val tracker = GazeTracker(reactContext.applicationContext, trackerListener)

  override fun isSupported(): Boolean =
    reactApplicationContext.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)

  override fun getCameraPermissionStatus(): String = permissionStatus()

  override fun requestCameraPermission(promise: Promise) {
    if (hasCameraPermission()) {
      promise.resolve(GRANTED)
      return
    }
    val activity = reactApplicationContext.currentActivity as? PermissionAwareActivity
    if (activity == null) {
      promise.reject("no_activity", "Cannot request the camera permission without a foreground activity.")
      return
    }
    val listener = PermissionListener { requestCode, _, grantResults ->
      if (requestCode != PERMISSION_REQUEST_CODE) return@PermissionListener false
      val granted = grantResults.isNotEmpty() &&
        grantResults[0] == PackageManager.PERMISSION_GRANTED
      promise.resolve(if (granted) GRANTED else DENIED)
      true
    }
    UiThreadUtil.runOnUiThread {
      activity.requestPermissions(arrayOf(Manifest.permission.CAMERA), PERMISSION_REQUEST_CODE, listener)
    }
  }

  override fun start(options: ReadableMap, promise: Promise) {
    if (!isSupported()) {
      promise.reject("unsupported", "This device has no front camera.")
      return
    }
    if (!hasCameraPermission()) {
      promise.reject(
        "permission_denied",
        "Camera permission has not been granted. Call requestCameraPermission() first.",
      )
      return
    }
    val owner = reactApplicationContext.currentActivity as? LifecycleOwner
    if (owner == null) {
      promise.reject("no_activity", "Gaze tracking needs a foreground activity that is a LifecycleOwner.")
      return
    }
    val maxFrameRate =
      if (options.hasKey("maxFrameRate") && !options.isNull("maxFrameRate")) {
        options.getDouble("maxFrameRate")
      } else {
        30.0
      }
    // 'gpu' (default) tries MediaPipe's GPU delegate and falls back to the CPU.
    val preferGpu =
      !(options.hasKey("androidDelegate") && options.getString("androidDelegate") == "cpu")
    UiThreadUtil.runOnUiThread {
      tracker.start(owner, maxFrameRate, preferGpu)
      promise.resolve(null)
    }
  }

  override fun stop(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      tracker.stop()
      promise.resolve(null)
    }
  }

  override fun invalidate() {
    UiThreadUtil.runOnUiThread { tracker.stop() }
    super.invalidate()
  }

  // Called on MediaPipe / analysis threads.

  private fun emitSample(sample: GazeTracker.Sample) {
    val features = Arguments.createArray()
    sample.features.forEach { features.pushDouble(it) }
    val map = Arguments.createMap().apply {
      putDouble("timestamp", sample.timestampMs)
      putBoolean("faceDetected", sample.faceDetected)
      putDouble("estimateX", sample.estimateX)
      putDouble("estimateY", sample.estimateY)
      putArray("features", features)
      putDouble("headYaw", sample.headYaw)
      putDouble("headPitch", sample.headPitch)
      putDouble("headRoll", sample.headRoll)
      putDouble("leftEyeBlink", sample.leftEyeBlink)
      putDouble("rightEyeBlink", sample.rightEyeBlink)
      putDouble("faceDistance", -1.0)
      putDouble("latencyMs", sample.latencyMs)
    }
    emitOnGazeSample(map)
  }

  private fun emitError(code: String, message: String) {
    emitOnGazeError(
      Arguments.createMap().apply {
        putString("code", code)
        putString("message", message)
      },
    )
  }

  override fun getStats(): WritableMap {
    val stats = tracker.stats()
    return Arguments.createMap().apply {
      putDouble("uptimeMs", stats.uptimeMs)
      putDouble("cameraFrames", stats.cameraFrames.toDouble())
      putDouble("processedFrames", stats.processedFrames.toDouble())
      putDouble("emittedSamples", stats.emittedSamples.toDouble())
      putDouble("faceSamples", stats.faceSamples.toDouble())
      putDouble("cpuTimeMs", stats.cpuTimeMs)
      putDouble("memoryBytes", stats.memoryBytes)
      putString("backend", stats.backend)
      putString("videoFormat", stats.videoFormat)
      putDouble("deliveryMsSum", stats.deliveryMsSum)
      putDouble("processingMsSum", stats.processingMsSum)
    }
  }

  override fun now(): Double = SystemClock.uptimeMillis().toDouble()

  // The iris model and its calibration are iOS only (research).
  override fun irisCalibrationStart() {}

  override fun irisCalibrationRecord(x: Double, y: Double) {}

  override fun irisCalibrationPause() {}

  override fun irisCalibrationSolve(): WritableMap? = null

  override fun setIrisCalibration(adjustment: ReadableArray) {}

  // Research export (iOS only).
  override fun exportPickFolder(promise: Promise) {
    promise.reject("export", "Not available on Android")
  }

  override fun exportFolderName(): String = ""

  override fun exportClearFolder() {}

  override fun exportWriteText(name: String, text: String, promise: Promise) {
    promise.reject("export", "Not available on Android")
  }

  override fun exportMoveEyeCrops(name: String, promise: Promise) {
    promise.reject("export", "Not available on Android")
  }

  // No eye network on Android.
  override fun getEyeNetwork(): String = ""

  override fun getDeviceInfo(): WritableMap {
    val metrics = DisplayMetrics()
    val display = reactApplicationContext.getSystemService(DisplayManager::class.java)
      ?.getDisplay(Display.DEFAULT_DISPLAY)
    @Suppress("DEPRECATION")
    if (display != null) display.getRealMetrics(metrics) else metrics.setTo(reactApplicationContext.resources.displayMetrics)
    val density = metrics.density.toDouble()
    val widthDp = metrics.widthPixels / density
    val heightDp = metrics.heightPixels / density
    // xdpi/ydpi are physical pixels per inch as reported by the OEM.
    val dpPerInch = (metrics.xdpi + metrics.ydpi) / 2.0 / density
    return Arguments.createMap().apply {
      putString("model", "${Build.MANUFACTURER} ${Build.MODEL}")
      putDouble("screenWidth", minOf(widthDp, heightDp))
      putDouble("screenHeight", maxOf(widthDp, heightDp))
      putDouble("pointsPerInch", dpPerInch)
      putString("pointsPerInchSource", "display")
      putString("videoFormats", "")
    }
  }

  private fun hasCameraPermission(): Boolean =
    ContextCompat.checkSelfPermission(reactApplicationContext, Manifest.permission.CAMERA) ==
      PackageManager.PERMISSION_GRANTED

  private fun permissionStatus(): String {
    if (hasCameraPermission()) return GRANTED
    // Android cannot tell "never asked" from "denied once" without an activity
    // and its own bookkeeping, so report undetermined and let a request decide.
    return UNDETERMINED
  }

  companion object {
    const val NAME = NativeGazeSpec.NAME
    private const val PERMISSION_REQUEST_CODE = 0x6A2E
    private const val GRANTED = "granted"
    private const val DENIED = "denied"
    private const val UNDETERMINED = "undetermined"
  }
}
