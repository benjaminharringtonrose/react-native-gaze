# Contributing

Contributions are very welcome, especially **device testing**. Reports like "works on a Pixel 8, the point is mirrored on a Galaxy S24" are exactly what the project needs right now.

## Set up

```sh
git clone https://github.com/benjaminharringtonrose/react-native-gaze
cd react-native-gaze
yarn
```

| Command | What it does |
|---|---|
| `yarn typecheck` | Run the TypeScript checks |
| `yarn lint` | Run ESLint and Prettier |
| `yarn test` | Run the Jest unit tests |
| `yarn example ios` / `yarn example android` | Run the example app |
| `yarn docs:dev` | Run this website locally |

The example app's iOS project uses Swift Package Manager (no CocoaPods): run `npx react-native spm update` in `example/` once after cloning, and again after updating React Native.

## Repository layout

```text
src/            TypeScript API: hook, calibration, filter, components
ios/            Objective-C++ (ARKit) + Package.swift
android/        Kotlin (CameraX + MediaPipe) + bundled model
example/        Example app
docs/           This website (VitePress)
RNGaze.podspec  CocoaPods spec
```

## Rules for the iOS code

- **Objective-C++ only.** React Native's SwiftPM autolinker can't build a target that mixes Swift with C-family sources.
- **Keep `ios/Package.swift` and `RNGaze.podspec` in sync:** the same sources, frameworks and settings.

## Reporting a device result

Please include:

- the device model and OS version
- whether you used CocoaPods or SwiftPM
- `calibration.trainingError` after a calibration
- whether the uncalibrated point (iOS) moves the right way left/right and up/down

## License

By contributing, you agree that your contributions are licensed under the MIT License.

## Releasing

1. Bump `version` in `package.json` and merge to `main`.
2. Create a GitHub release with a tag that matches the version, for example `v0.2.0`. Mark it as a pre-release to publish under the `next` dist-tag instead of `latest`.
3. The **Publish to npm** workflow typechecks, runs the tests, builds `lib/` and **stages** the version on npm with provenance (`npm stage publish`). It needs an npm token that can stage publishes, in the `NPM_TOKEN` repository secret.
4. Approve the staged version on npmjs.com (this asks for your 2FA). It goes live under the release's dist-tag.
