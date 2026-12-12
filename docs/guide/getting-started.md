# Getting started

This page takes you from an empty screen to a dot that follows your eyes. It assumes a React Native **0.88** app on the **New Architecture**, running on a physical device. The simulator and the emulator have no camera to track.

## 1. Install

```sh
npm install react-native-gaze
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

On iOS you'll see a usable point straight away, about 1.5–2 cm from where you look, with nothing for the user to set up. On Android the point is only a rough guess for now.

For a pointer that follows the eyes, `useGazeAnimated` avoids re-rendering your screen at the sample rate:

```tsx
const { position, faceDetected } = useGazeAnimated();
return <GazePointer position={position} visible={faceDetected} />;
```

## 4. Put the gaze on your buttons

Wrap buttons in [`GazePressable`](/api/gaze-target) inside a [`GazeTargetProvider`](/guide/gaze-targets): the gaze snaps to the nearest one, so a centimetre of error still lands on the right button.

```tsx
<GazeTargetProvider point={point} dwell>
  <GazePressable onPress={play}>
    <Text>Play</Text>
  </GazePressable>
</GazeTargetProvider>
```

## Try the example app

The repository's example app has a permission screen, a live pointer and gaze buttons:

```sh
git clone https://github.com/benjaminharringtonrose/react-native-gaze
cd react-native-gaze
yarn
yarn example ios      # or: yarn example android
```

## Next steps

- [Gaze targets](/guide/gaze-targets): buttons the gaze snaps to.
- [Animations & performance](/guide/performance): battery, latency and drawing a pointer.
- [Dwell selection](/guide/dwell-selection): select by looking.
- [Designing for gaze](/guide/design): target sizes and timing that work.
