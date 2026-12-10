# ImplicitCalibration

Opt-in. Refines the uncalibrated gaze estimate from moments when your app knows where the user is looking, such as a tap on a button. There is no calibration screen.

```tsx
import { ImplicitCalibration, useGaze } from 'react-native-gaze';

function Screen() {
  const implicit = useMemo(() => new ImplicitCalibration(), []);
  const { point, observeTouch } = useGaze({ implicitCalibration: implicit });

  return (
    <Pressable onPressIn={observeTouch} onPress={openItem}>
      <Text>Open</Text>
    </Pressable>
  );
}
```

`observeTouch` takes the touch event, finds what the tracker estimated in the 400 ms before the touch, and learns the difference. Use `onPressIn`: the eyes are on a target when the finger lands, and they may already have moved on by `onPress`. `useGazeAnimated` and `useGazeSharedValue` return `observeTouch` too.

## How it works

The correction is a scale and an offset on each axis, about the screen center. It starts as "no change", and a prior keeps it close to that, so one or two taps move it only a little.

- **Bad taps are ignored.** A tap more than `maxDistance` (250 pt, about 4 cm) from the current estimate doesn't count. The user was probably not looking at what they tapped.
- **Old taps fade.** Each new tap keeps 90% of the weight of earlier ones, so roughly the last 10 taps count. The correction follows changes in posture.
- **It applies only to the uncalibrated estimate.** It is ignored while a [`GazeCalibration`](/api/gaze-calibration) is in use.

## What to expect

On recorded sessions from one person on an iPhone 17, error on targets it never saw:

| Taps | Error  |
| ---- | ------ |
| 0    | 2.6 cm |
| 3    | 2.4 cm |
| 5    | 2.4 cm |
| 12   | 2.2 cm |

That person's data trained the built-in model, so this is the case where implicit calibration helps least. For other people it is expected to matter more, but that hasn't been measured yet.

## Options

```ts
new ImplicitCalibration({
  scalePrior: 0.1, // resistance to stretching, in edge-of-screen taps
  offsetPrior: 0.5, // resistance to shifting, in taps
  decay: 0.9, // weight kept by earlier taps at each new one
  maxDistance: 250, // ignore taps farther than this from the estimate (pt)
  windowMs: 400, // gaze samples before the tap that are used
  horizontalReach: 'balanced', // or 'full', or a number from 0 to 1; see below
});
```

`horizontalReach` picks how the horizontal stretch is fitted. `'balanced'` (the default) gives the smallest average error, but on noisy estimates that leaves the point short of the left and right edges. With the iris model on 7 recorded sessions, after a 5-dot calibration, the point travels about 85% as far as the eyes. `'full'` fits the stretch so the point travels as far as the eyes (about 96%) and reaches the edges, for a little more error and jitter: 0.72 cm horizontally instead of 0.66 (iris model), 1.25 instead of 0.95 (built-in model). On some sessions it overshoots, up to about 112% of the way. A number from 0 to 1 picks a stretch between the two (0 is `'balanced'`, 1 is `'full'`), with the offset re-fitted to it: 0.5 travels about 91% of the way on average and at most about 103%, for 0.65 cm instead of 0.63 (iris model). The vertical axis already reaches about 100% and is not affected. Change it later with the `horizontalReach` property; it re-fits at once.

## Methods

| Method                                            | Description                                                                                                                                     |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `observe(target, screen, now?)`                   | The user is looking at `target` (normalized 0..1). Returns `'accepted'`, `'too-far'` or `'no-data'`. `screen` is `{ width, height }` in points. |
| `add(estimate, target)`                           | Adds a pair directly, without the distance check.                                                                                               |
| `recenter(pairs)`                                 | Re-centres from one or two `{ estimate, target }` pairs, keeping the learned stretch. Returns the offset change `{ x, y }`.                     |
| `apply(point)`                                    | The corrected point.                                                                                                                            |
| `addSample(timestamp, point)`                     | Records an uncorrected estimate. `useGaze` does this for you.                                                                                   |
| `reset()`                                         | Back to no correction.                                                                                                                          |
| `count`                                           | Taps accepted so far.                                                                                                                           |
| `correction`                                      | `{ x: { scale, offset }, y: { scale, offset } }`                                                                                                |
| `horizontalReach`                                 | `'balanced'`, `'full'`, or a number from 0 to 1; settable.                                                                                      |
| `toJSON()` / `ImplicitCalibration.fromJSON(data)` | Save it between launches, for example with AsyncStorage or MMKV.                                                                                |

`recenter` is for a saved calibration used in a later session. Between sessions the estimate mostly shifts (ARKit places the eyes a little differently each time), and a shift needs only one or two dots to measure: show the user a dot or two (for example at 50% across, 35% and 65% down), take the median estimate while they look at each, and pass the pairs. The stretch is kept, and every stored observation is moved by the shift so later taps refine from there. On recorded sessions with the iris model (calibrated in one session, used in another): 3.0 cm as saved, 1.45 cm after a 2-dot re-centre, 1.3 cm after a fresh 5-dot calibration.

`observeTouch(calibration, event, screen, now?)` is also exported as a standalone function, for use outside `useGaze`.
