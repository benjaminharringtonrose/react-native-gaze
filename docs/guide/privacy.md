# Privacy

Gaze data is sensitive: it can reveal what someone reads, what they are interested in, and more. react-native-gaze is designed so that the library itself never shares any of it.

## What the library does

- **Camera frames stay on the device and in memory.** Each frame is analyzed and dropped. Nothing is written to disk.
- **No network access.** The library makes no network requests. The Android face model is bundled in the app, not downloaded.
- **No analytics or telemetry.**
- **What reaches JavaScript:** only numbers (a gaze estimate, a short feature vector, head angles, blink values and distance). No images and no face landmarks. The opt-in `includeRaw` start option (iOS, for research) adds 42 raw ARKit signals per sample: eye positions and directions, head axes and eye blend shapes. Treat those as face data.
- **Eye images are never stored**, unless your app sets the research-only `eyeCropFile` start option (iOS). That writes small grayscale images of both eyes from every frame to a file in your app's Documents folder on the device. It sends nothing anywhere, but those files are images of the user's eyes: use it only with consent, and delete them when done.
- **Calibration models stay in memory**, unless your app stores them. That includes `ImplicitCalibration`, which keeps only a handful of running sums.

## What your app is responsible for

Once samples reach your JavaScript, they're your app's data. If you store or send them:

- Say so in your privacy policy, and in the App Store and Google Play data-safety declarations.
- Ask for consent where the law requires it. Gaze and face data can count as biometric data in some places, such as under the GDPR, BIPA and CCPA.
- Prefer sending aggregates, such as a heatmap or a single attention score, over raw streams.

## Permission text

Explain plainly why you need the camera, and that images stay on the phone:

```xml
<key>NSCameraUsageDescription</key>
<string>The front camera is used on this device to estimate where you are looking. Images never leave your phone.</string>
```

## iOS privacy manifest

The library itself uses none of the "required reason" APIs that Apple's privacy manifests cover. Your app's own `PrivacyInfo.xcprivacy` should describe any gaze data your app collects.
