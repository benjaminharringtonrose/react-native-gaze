# Roadmap

This is the plan, not a promise. Ideas and pull requests are welcome in [GitHub issues](https://github.com/benjaminharringtonrose/react-native-gaze/issues).

## Before 1.0

- [x] iOS example builds with SwiftPM (Xcode 26) and runs on an iPhone 17
- [x] Measure iOS accuracy on a device (iPhone 17: 1.5–2.1 cm)
- [ ] Measure iOS accuracy for more people, and refit the model on their data
- [ ] Build and run the Android example; confirm the head-pose signs
- [ ] Build with CocoaPods in CI
- [x] Publish to npm
- [ ] CI: build the example apps for iOS with CocoaPods (SwiftPM and Android build in CI)

## Next

- **More accurate with no setup:** more recorded sessions, from more people and places, for the eye network.
- **Landscape and iPad orientations**, using the interface orientation in the iOS projection.
- **Blink and long-blink events** as first-class callbacks, for confirming a selection.
- **An eye network for Android**, so it gets the same no-setup accuracy as iOS.
- **On-device validation:** show a few test points and report the real-world error.
- **iPhones without TrueDepth** (SE): a MediaPipe-based tracker on iOS, behind the same API.

## Later

- ~~A built-in `useDwell` hook with hit areas measured from views~~: [gaze targets](/guide/gaze-targets), with magnetism and dwell.
- Heatmap utilities for UX research, computed on the device
- An Expo config plugin
