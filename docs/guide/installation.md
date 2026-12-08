# Installation

## Requirements

| | Minimum |
|---|---|
| React Native | 0.88, New Architecture |
| iOS | 15.1, on a device with a TrueDepth (Face ID) camera |
| Android | API 24 (Android 7.0), with a front camera |
| Expo | A development build. Expo Go can't load native modules. |

## Install the package

::: code-group

```sh [npm]
npm install react-native-gaze
```

```sh [yarn]
yarn add react-native-gaze
```

```sh [pnpm]
pnpm add react-native-gaze
```

:::

To try unreleased changes, install from GitHub instead: `npm install github:benjaminharringtonrose/react-native-gaze`. The package builds its JavaScript output (`lib/`) through its `prepare` script when installed from git.

### Optional: Reanimated

To move gaze-driven UI on the UI thread, also install [`react-native-reanimated`](https://docs.swmansion.com/react-native-reanimated/) (3 or later) and use [`react-native-gaze/reanimated`](/api/reanimated). It's an optional peer dependency: skip it and everything else works, including [`useGazeAnimated`](/api/use-gaze-animated) with the built-in `Animated`.

## iOS

### Camera usage description

Add this to your app's `Info.plist`, or the app is terminated the first time it asks for the camera:

```xml
<key>NSCameraUsageDescription</key>
<string>The front camera is used on this device to estimate where you are looking.</string>
```

### CocoaPods

CocoaPods is React Native's default. Nothing is specific to this library:

```sh
cd ios && pod install
```

The pod is called `RNGaze` and links `ARKit` and `AVFoundation`.

### Swift Package Manager

React Native 0.87 added experimental support for building iOS apps with Swift Package Manager instead of CocoaPods. react-native-gaze supports it out of the box: it ships `ios/Package.swift`, which React Native's autolinker uses directly.

To convert an app:

```sh
# A project that has never run `pod install`
npx react-native spm add

# A project that uses CocoaPods today
npx react-native spm add --deintegrate
```

When it runs, the autolinker reports the library like this:

```text
[generate-spm-autolinking] Found npm native module: RNGaze → …
[generate-spm-autolinking] Self-managed: RNGaze → … (using its own Package.swift)
```

::: details Why the iOS code is Objective-C++ only
React Native's SwiftPM autolinker refuses to build a library that mixes Swift with Objective-C or C++, because a SwiftPM target can only contain one language. A TurboModule needs Objective-C++ for its generated spec, so the whole iOS implementation is Objective-C++. ARKit is fully usable from Objective-C.
:::

::: warning Remote SwiftPM mode
The experimental remote mode (`RN_SPM_REMOTE_URL`) is not supported, because `Package.swift` points at the app's local React Native packages. If you use remote mode, delete the library's `ios/Package.swift` and run `npx react-native spm scaffold` to generate a manifest from the podspec.
:::

## Android

There is nothing to configure. The library adds:

- the `CAMERA` permission, and the front camera as an optional hardware feature, to the merged manifest
- CameraX and MediaPipe Tasks Vision as dependencies
- the MediaPipe Face Landmarker model, `face_landmarker.task` (3.7 MB), as an asset

To override the dependency versions, set them in `android/gradle.properties`:

```properties
RNGaze_mediapipeVersion=0.10.21
RNGaze_cameraxVersion=1.4.2
```

Your `MainActivity` must be a `LifecycleOwner`. React Native's `ReactActivity` already is.

## Expo

Use a [development build](https://docs.expo.dev/develop/development-builds/introduction/), and add the iOS usage description through `app.json`:

```json
{
  "expo": {
    "ios": {
      "infoPlist": {
        "NSCameraUsageDescription": "The front camera is used on this device to estimate where you are looking."
      }
    }
  }
}
```

## Check it's linked

```ts
import { Gaze } from 'react-native-gaze';

console.log(Gaze.isSupported());
```

This prints `false`, instead of throwing, when the native module isn't linked or the device can't track gaze. `Gaze.start()` rejects with an explanation when the module is missing.
