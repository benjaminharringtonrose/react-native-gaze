# Troubleshooting

## `Gaze.isSupported()` returns false

- **The native module isn't linked.** Rebuild the app after installing: run `pod install` or `npx react-native spm`. Expo Go can't load it; use a development build.
- **iOS device without TrueDepth.** The iPhone SE and Touch ID iPads can't run ARKit face tracking.
- **Simulator or emulator.** There's no camera; use a physical device.

## `start` rejects with `permission_denied`

Call `Gaze.requestCameraPermission()` first. If the user denied it, only the system Settings app can re-enable it:

```ts
import { Linking } from 'react-native';
Linking.openSettings();
```

## The app crashes when asking for the camera (iOS)

`NSCameraUsageDescription` is missing from `Info.plist`. See [Installation](/guide/installation#camera-usage-description).

## SwiftPM: "invalid header layout: umbrella header found …"

```text
target 'RNGaze' has invalid header layout: umbrella header found at
'…/libs/RNGaze/RNGaze.h', but directories exist next to it: …/.swiftpm
```

This happens with versions before the fix that gave the package its own `include/` directory. Update react-native-gaze, then run `npx react-native spm update`.

## SwiftPM: "Missing Package.swift for: react-native-gaze"

The autolinker couldn't find `ios/Package.swift` in the installed package. This usually means a partial install. Reinstall the package, then run `npx react-native spm update`.

## The point is mirrored, or drifts to one side

- **Recalibrate.** Calibration fixes offsets and mirroring.
- **Check orientation.** Only portrait is supported.
- **Upgraded from 0.1?** iOS calibrations saved with 0.1.x were fitted against the old estimate and give wrong points with 0.2. Discard them and recalibrate.
- If the *uncalibrated* iOS point is mirrored left/right on your device, please [open an issue](https://github.com/benjaminharringtonrose/react-native-gaze/issues) with the device model. Both axes have been checked on an iPhone 17 only.

## The point jitters

- Turn smoothing up: `useGaze({ smoothing: { minCutoff: 0.5 } })`.
- Improve the lighting, and avoid strong light behind the user.
- Hold the phone closer, at 30–40 cm.

## The point lags behind the eyes

Raise `beta`, for example `useGaze({ smoothing: { beta: 0.8 } })`, or turn smoothing off to compare.

## Android: `model_load_failed`

The bundled `face_landmarker.task` asset is missing from the APK. Check that no asset-stripping step, such as a custom `aaptOptions` setting or a resource shrinker rule, removes `.task` files.

## `interrupted`

The camera was taken away from the app, for example when it went to the background or another app started using the camera. Tracking resumes on its own when the camera becomes available again.
