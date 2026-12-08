# Getting started

This page takes you from an empty screen to a dot that follows your eyes. It assumes a React Native **0.88** app on the **New Architecture**, running on a physical device. The simulator and the emulator have no camera to track.

## 1. Install

The package is not on npm yet. Install it from GitHub:

```sh
npm install github:benjaminharringtonrose/react-native-gaze
```

Then follow the [platform setup](/guide/installation). In short:

::: code-group

```sh [iOS · CocoaPods]
cd ios && pod install
```

```sh [iOS · SwiftPM]
npx react-native spm
```

```sh [Android]
# Nothing to do: the camera permission and model are bundled.
```

:::

On iOS, add a camera usage description to `Info.plist`:

```xml
<key>NSCameraUsageDescription</key>
<string>The front camera is used on this device to estimate where you are looking.</string>
```

## 2. Ask for the camera

```tsx
import { Gaze } from 'react-native-gaze';

if (!Gaze.isSupported()) {
  // iOS without TrueDepth, or no front camera.
}

const status = await Gaze.requestCameraPermission();
// 'granted' | 'denied' | 'undetermined'
```

## 3. Track gaze

```tsx
import { GazePointer, useGaze } from 'react-native-gaze';

export function Screen() {
  const { point, faceDetected, status, error } = useGaze();

  return (
    <>
      {/* your UI */}
      <GazePointer point={point} />
    </>
  );
}
```

`point.x` and `point.y` are in window coordinates (dp), the same units as your layout.

On iOS you'll see a reasonable point straight away. On Android the uncalibrated point is only a rough guess: calibrate first.

## 4. Calibrate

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
  const [calibrating, setCalibrating] = useState(true);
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

Calibration takes about 15 seconds: nine dots, each shown for 1.7 seconds. Then [save the model](/guide/persistence) so the user doesn't have to repeat it every launch.

## Try the example app

The repository's example app has a permission screen, calibration and a live pointer:

```sh
git clone https://github.com/benjaminharringtonrose/react-native-gaze
cd react-native-gaze
yarn
yarn example ios      # or: yarn example android
```

## Next steps

- [Calibration](/guide/calibration): how it works and how to tune it.
- [Dwell selection](/guide/dwell-selection): select by looking.
- [Designing for gaze](/guide/design): target sizes and timing that work.
