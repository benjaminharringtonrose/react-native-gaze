# Designing for gaze

Gaze isn't a mouse. Eyes jump between points rather than gliding (these jumps are called saccades), they never hold perfectly still, and they look at things without meaning to choose them. Interfaces that work with gaze are designed around that.

## How big should targets be?

Expect an error of **1–2 cm** on a phone: on an iPhone 17 the uncalibrated iOS estimate measured 1.5–2.1 cm, and implicit calibration can bring it closer to 1 cm. That's a few degrees of visual angle at 30–40 cm, which is typical for camera-based tracking.

| Layout | Works with gaze? |
|---|---|
| 2 × 3 grid of large tiles | ✅ Reliable |
| Screen halves or quadrants | ✅ Very reliable |
| A vertical list of full-width rows, at least 80 dp tall | ✅ Usually |
| A standard 44 dp button | ⚠️ Only with a generous hit area |
| Keyboard keys, small icons, text links | ❌ Too small |

Grow the gaze hit area beyond the visual bounds: a button can look normal-sized and still accept gaze over a larger area.

## Don't make everything clickable

If looking at something activates it, users can't look without activating things. Keep a clear separation:

- **Look to focus, dwell to select.** See [Dwell selection](/guide/dwell-selection).
- **Look to focus, blink or tap to confirm.** This is fast for users who can tap.
- **Passive use:** pause a video or scroll, where an accidental trigger does no harm.

## Always show feedback

Show a highlight on what's focused and a progress indicator during a dwell. Without them, users can't tell whether the tracker sees them correctly.

## Handle "no face"

Faces leave the frame all the time. Show a gentle hint ("Move into view") rather than freezing the last point on screen, which reads as a bug. `faceDetected` from `useGaze` tells you when.

## Accessibility notes

- **Offer gaze as an option**, never as the only input.
- **Let users adjust** the dwell time, target size and smoothing.
- **Make recalibration easy to reach**, for example from a settings screen or by a long blink.
- **Respect the system:** on iOS, people who rely on eye tracking may also use the built-in *Eye Tracking* accessibility feature (iOS 18+). Your gaze features shouldn't fight it.
