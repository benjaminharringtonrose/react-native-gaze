---
layout: home

hero:
  name: react-native-gaze
  text: Know where your users are looking.
  tagline: On-device eye gaze tracking for React Native. ARKit on iOS, MediaPipe on Android, a few lines of JavaScript in your app.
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
    title: Calibration built in
    details: A drop-in 9-point calibration screen fits a per-user model in milliseconds. Save it as JSON and restore it on the next launch.
  - icon: 🧈
    title: Smooth, not laggy
    details: A One Euro filter keeps a steady gaze steady and still follows quick glances across the screen. Every parameter is tunable.
  - icon: 📦
    title: CocoaPods and SwiftPM
    details: A New Architecture TurboModule for React Native 0.88. It ships a podspec and a self-managed Package.swift for React Native's Swift Package Manager integration.
  - icon: ⚛️
    title: React-first API
    details: One hook for the common case, a callback path for Reanimated and per-frame work, and a reference-counted tracker that many components can share.
---

<div class="status-banner">

**Pre-release (0.2.0).** [Install from npm](/guide/installation#install-the-package). The iOS example builds with SwiftPM on Xcode 26 and runs on an iPhone 17. The Android module compiles in CI but has not been run on a device yet. See [platform support](/guide/platform-support) for exactly what has been checked.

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
