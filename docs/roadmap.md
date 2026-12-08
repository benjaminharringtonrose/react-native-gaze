# Roadmap

This is the plan, not a promise. Ideas and pull requests are welcome in [GitHub issues](https://github.com/benjaminharringtonrose/react-native-gaze/issues).

## Before 1.0

- [x] iOS example builds with SwiftPM (Xcode 26) and runs on an iPhone 17
- [ ] Measure iOS accuracy on devices, and confirm the axis directions
- [ ] Build and run the Android example; confirm the head-pose signs
- [ ] Build with CocoaPods in CI
- [ ] Publish to npm
- [ ] CI: build the example apps for iOS (CocoaPods and SwiftPM) and Android

## Next

- **Landscape and iPad orientations**, using the interface orientation in the iOS projection.
- **Blink and long-blink events** as first-class callbacks, for confirming a selection.
- **A built-in `useDwell` hook** with hit areas measured from views.
- **Validation after calibration:** show a few test points and report the real-world error.
- **Android GPU delegate** for MediaPipe, made optional for devices where it's faster.
- **iPhones without TrueDepth** (SE): a MediaPipe-based tracker on iOS, behind the same API.

## Later

- On-device personalization that keeps adapting after calibration
- Heatmap utilities for UX research, computed on the device
- An Expo config plugin
