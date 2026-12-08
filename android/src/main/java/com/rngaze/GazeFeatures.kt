package com.rngaze

import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.hypot

/**
 * Turns MediaPipe Face Landmarker output into the gaze features sent to JS.
 *
 * Landmarks must already be in "mirror" space: the image the user would see
 * in a selfie preview, so +x is the user's right as they face the screen and
 * +y is down. Coordinates are in pixels so that distances are not distorted
 * by the image aspect ratio.
 */
internal object GazeFeatures {
  // MediaPipe Face Mesh indices (478-landmark model with irises).
  private val EYE_A = EyeIndices(corner1 = 33, corner2 = 133, upperLid = 159, lowerLid = 145, iris = 468)
  private val EYE_B = EyeIndices(corner1 = 263, corner2 = 362, upperLid = 386, lowerLid = 374, iris = 473)
  private const val NOSE_TIP = 1
  const val LANDMARK_COUNT = 478

  // Rough gains for the uncalibrated estimate. Android has no depth data, so
  // this is only good enough to show something before calibration.
  private const val GAIN_IRIS_X = 6.0
  private const val GAIN_IRIS_Y = 8.0
  private const val GAIN_YAW = 1.2
  private const val GAIN_PITCH = 1.2

  private data class EyeIndices(
    val corner1: Int,
    val corner2: Int,
    val upperLid: Int,
    val lowerLid: Int,
    val iris: Int,
  )

  /** Iris position within one eye: u along the eye (0 = left corner, 1 = right), v across it (+ = down), both in eye widths. */
  private data class EyeReading(val u: Double, val v: Double, val width: Double)

  class HeadPose(val yaw: Double, val pitch: Double, val roll: Double)

  class Result(
    val estimateX: Double,
    val estimateY: Double,
    val features: DoubleArray,
  )

  /**
   * Head pose from MediaPipe's 4x4 facial transformation matrix (column-major).
   * Returned in mirror space: positive yaw = turned toward the user's right.
   */
  fun headPose(matrix: FloatArray?): HeadPose {
    if (matrix == null || matrix.size < 16) return HeadPose(0.0, 0.0, 0.0)
    // Face z axis (third column) and x axis (first column) in camera space.
    val zx = matrix[8].toDouble()
    val zy = matrix[9].toDouble()
    val zz = matrix[10].toDouble()
    val xx = matrix[0].toDouble()
    val xy = matrix[1].toDouble()
    // The camera image is mirrored relative to the user, so flip yaw and roll.
    val yaw = -atan2(zx, zz)
    val pitch = asin(zy.coerceIn(-1.0, 1.0))
    val roll = -atan2(xy, xx)
    return HeadPose(yaw, pitch, roll)
  }

  /**
   * @param xs landmark x in pixels (mirror space)
   * @param ys landmark y in pixels (mirror space)
   */
  fun compute(
    xs: DoubleArray,
    ys: DoubleArray,
    imageWidth: Double,
    imageHeight: Double,
    pose: HeadPose,
  ): Result? {
    if (xs.size < LANDMARK_COUNT || ys.size < LANDMARK_COUNT) return null
    val a = readEye(xs, ys, EYE_A) ?: return null
    val b = readEye(xs, ys, EYE_B) ?: return null

    val u = (a.u + b.u) / 2.0 - 0.5
    val v = (a.v + b.v) / 2.0
    val noseX = xs[NOSE_TIP] / imageWidth - 0.5
    val noseY = ys[NOSE_TIP] / imageHeight - 0.5
    // Eye width relative to image width: a proxy for distance to the camera.
    val scale = (a.width + b.width) / 2.0 / imageWidth

    val estimateX = 0.5 + GAIN_IRIS_X * u + GAIN_YAW * pose.yaw
    val estimateY = 0.5 + GAIN_IRIS_Y * v - GAIN_PITCH * pose.pitch

    return Result(
      estimateX = estimateX.coerceIn(-1.0, 2.0),
      estimateY = estimateY.coerceIn(-1.0, 2.0),
      // Keep the order stable: calibration models are fitted against it.
      features = doubleArrayOf(u, v, pose.yaw, pose.pitch, noseX, noseY, scale),
    )
  }

  private fun readEye(xs: DoubleArray, ys: DoubleArray, eye: EyeIndices): EyeReading? {
    // Order the corners left -> right so u grows toward the user's right.
    var lx = xs[eye.corner1]
    var ly = ys[eye.corner1]
    var rx = xs[eye.corner2]
    var ry = ys[eye.corner2]
    if (lx > rx) {
      lx = rx.also { rx = lx }
      ly = ry.also { ry = ly }
    }
    val ax = rx - lx
    val ay = ry - ly
    val width = hypot(ax, ay)
    if (width < 1e-6) return null

    val ix = xs[eye.iris] - lx
    val iy = ys[eye.iris] - ly
    val u = (ix * ax + iy * ay) / (width * width)

    // Unit normal to the eye axis, pointing down in the image.
    val nx = -ay / width
    val ny = ax / width
    val midX = (lx + rx) / 2.0
    val midY = (ly + ry) / 2.0
    val v = ((xs[eye.iris] - midX) * nx + (ys[eye.iris] - midY) * ny) / width

    return EyeReading(u, v, width)
  }
}
