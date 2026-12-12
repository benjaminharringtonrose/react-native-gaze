# Platform support

## Devices

| Platform | Supported | Tracking method | Calibration |
|---|---|---|---|
| iPhone with Face ID (X and later, except the SE) | <span class="support-yes">Yes</span> | ARKit face tracking | Optional; improves accuracy |
| iPad Pro with Face ID | <span class="support-yes">Yes</span> | ARKit face tracking | Optional |
| iPhone SE, Touch ID iPads | <span class="support-no">No</span> | No TrueDepth camera | — |
| Android phones with a front camera | <span class="support-partial">Untested</span> | MediaPipe Face Landmarker | Required |
| iOS Simulator, Android emulator | <span class="support-no">No</span> | No camera | — |
| Web | <span class="support-no">No</span> | — | — |

`Gaze.isSupported()` tells you at runtime.

## Orientation

Portrait only for now. The iOS projection assumes portrait orientation; see the [roadmap](/roadmap).

## What has been verified

react-native-gaze is a work in progress (pre-release). This is exactly what has been checked, and how.

| Check | Status |
|---|---|
| TypeScript type-check, ESLint, `bob` build | ✅ Pass locally |
| Unit tests: calibration, screen correction, smoothing filter, gaze-target picking, benchmark maths (example app), start/stop sharing, unlinked module, optional Reanimated | ✅ 51 tests pass |
| React Native 0.88 codegen produces the spec the native code implements | ✅ Checked |
| SwiftPM autolinking finds `ios/Package.swift` (self-managed) | ✅ Checked on Linux and macOS |
| iOS Release build with SwiftPM, Xcode 26 | ✅ Builds |
| iOS app installed and launched on an iPhone 17 | ✅ Runs |
| iOS gaze accuracy on a device (iPhone 17, one person) | ✅ 1.5–2.1 cm uncalibrated; see `benchmarks/README.md` |
| iOS iris model (experimental) on recorded sessions (one person, 58 sessions) | ✅ About 1.6 cm uncalibrated, 0.8 cm after a 5-dot calibration |
| iOS accuracy for other people | ⏳ Not yet measured |
| iOS build with CocoaPods | ⏳ Not yet built |
| Android build (Gradle) | ✅ Builds in CI |
| Android on a device | ⏳ Not yet run |

Until the open items are checked, treat the Android implementation as untested code.
