---
layout: home

hero:
  name: react-native-gaze
  text: Eye gaze tracking for React Native.
  tagline: On-device eye gaze tracking for React Native. On iOS, ARKit face tracking with an iris detector and a small eye network trained for the job; on Android, MediaPipe face landmarks. One hook in your app.
  image:
    src: /logo.svg
    alt: react-native-gaze
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: How it works
      link: /guide/how-it-works
    - theme: alt
      text: GitHub
      link: https://github.com/benjaminharringtonrose/react-native-gaze

features:
  - icon: 👁️
    title: Gaze, not just faces
    details: A screen point in window coordinates, updated up to 30 times a second, plus head pose, blinks and distance. Not a face box you have to turn into something useful.
  - icon: 🔒
    title: Private by design
    details: Every frame is processed on the device and thrown away. No images, landmarks or gaze data leave the phone unless your app sends them.
  - icon: 🎯
    title: No calibration needed on iOS
    details: A head + eye model gives 1.5–2 cm out of the box on an iPhone 17. A few calibration dots can sharpen it, and a drop-in 9-point screen is there when you want it.
  - icon: 🔬
    title: An iris model and an eye network
    details: "Experimental on iOS: MediaPipe's iris detector and a small eye-image network, fine-tuned on recorded sessions, feed a model for each eye. About 0.8 cm after a 5-dot calibration (one person so far)."
  - icon: 🧲
    title: Gaze targets
    details: Wrap buttons in GazeTarget and the gaze snaps to the nearest one, with a subtle highlight, optional look-to-press, and taps that quietly correct the estimate.
  - icon: 🔋
    title: Light on the battery
    details: The camera runs no faster than you need, and a pointer can move through Animated or Reanimated without re-rendering your screen.
  - icon: 🧈
    title: Smooth, not laggy
    details: A One Euro filter keeps a steady gaze steady and still follows quick glances across the screen. Every parameter is tunable.
  - icon: 📦
    title: CocoaPods and SwiftPM
    details: A New Architecture TurboModule for React Native 0.88. It ships a podspec and a self-managed Package.swift for React Native's Swift Package Manager integration.
  - icon: ⚛️
    title: React-first API
    details: One hook for the common case, Animated and optional Reanimated hooks for drawing at the gaze point, and a reference-counted tracker that many components can share.
---

<div class="status-banner">

**Work in progress (0.3.0, pre-release).** The library is still being built: the API, the models and their accuracy change between releases, and it has been tested on one person and one phone so far. [Install from npm](/guide/installation#install-the-package) to try it. The iOS example builds with SwiftPM on Xcode 26 and runs on an iPhone 17. The Android module compiles in CI but has not been run on a device yet. See [platform support](/guide/platform-support) for exactly what has been checked.

</div>

<div style="max-width: 1152px; margin: 32px auto 0; padding: 0 24px;">

## Try it in your browser

<GazeDemo />

## A complete gaze-aware screen

```tsx
import { useState } from 'react';
import {
  GazeCalibrationView,
  GazePointer,
  useGaze,
  type GazeCalibration,
} from 'react-native-gaze';

export function Screen() {
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const { point } = useGaze({ enabled: !calibrating, calibration });

  if (calibrating) {
    return (
      <GazeCalibrationView
        onComplete={(model) => {
          setCalibration(model);
          setCalibrating(false);
        }}
      />
    );
  }

  return <GazePointer point={point} />;
}
```

</div>
