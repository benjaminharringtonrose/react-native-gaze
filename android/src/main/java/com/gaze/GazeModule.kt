package com.gaze

import com.facebook.react.bridge.ReactApplicationContext

class GazeModule(reactContext: ReactApplicationContext) :
  NativeGazeSpec(reactContext) {

  override fun multiply(a: Double, b: Double): Double {
    return a * b
  }

  companion object {
    const val NAME = NativeGazeSpec.NAME
  }
}
