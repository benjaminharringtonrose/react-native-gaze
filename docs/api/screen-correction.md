# ScreenCorrection

Optional. A stretch and a shift of the uncalibrated gaze estimate on each axis, fitted from a few calibration dots. Five dots (the four corners and the centre) take about 9 seconds and fit both; one or two dots can re-centre a saved correction later.

```tsx
import { ScreenCorrection, useGaze } from 'react-native-gaze';

function Screen() {
  const correction = useMemo(() => new ScreenCorrection(), []);
  const { point } = useGaze({ screenCorrection: correction });
  // ...
}
```

Your app shows the dots. For each dot, take the median of the uncalibrated estimates (`sample.estimateX`, `sample.estimateY` from `Gaze.addSampleListener`) while the user looks at it, skipping the first 0.5 s or so while the eyes land, and add the pair:

```ts
correction.add({ x: medianX, y: medianY }, dot); // dot: { x, y }, normalized 0..1
```

## How it works

The correction is a scale and an offset on each axis, about the screen centre:

```
corrected = scale * (estimate - 0.5) + 0.5 + offset
```

It starts as "no change", and a prior keeps it close to that, so one or two dots move it only a little. The stretch never drops below 0.2, so an axis is never mirrored. It applies only to the uncalibrated estimate, and is ignored while a [`GazeCalibration`](/api/gaze-calibration) is in use.

## Options

```ts
new ScreenCorrection({
  scalePrior: 0.1, // resistance to stretching, in pairs at the screen edge
  offsetPrior: 0.5, // resistance to shifting, in pairs
  decay: 0.9, // weight kept by earlier pairs at each new one
  horizontalReach: 'balanced', // or 'full', or a number from 0 to 1; see below
});
```

`horizontalReach` picks how the horizontal stretch is fitted. `'balanced'` (the default) gives the smallest average error, but on noisy estimates that leaves the point short of the left and right edges. With the iris model on 7 recorded sessions, after a 5-dot calibration, the point travels about 85% as far as the eyes. `'full'` fits the stretch so the point travels as far as the eyes (about 96%) and reaches the edges, for a little more error and jitter: 0.72 cm horizontally instead of 0.66 (iris model), 1.25 instead of 0.95 (built-in model). On some sessions it overshoots, up to about 112% of the way. A number from 0 to 1 picks a stretch between the two (0 is `'balanced'`, 1 is `'full'`), with the offset re-fitted to it: 0.5 travels about 91% of the way on average and at most about 103%, for 0.65 cm instead of 0.63 (iris model). The vertical axis already reaches about 100% and is not affected. Change it later with the `horizontalReach` property; it re-fits at once.

## Methods

| Method                                         | Description                                                                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `add(estimate, target)`                        | Adds a pair: the uncorrected estimate while the user looked at a dot, and the dot (normalized 0..1).                        |
| `recenter(pairs)`                              | Re-centres from one or two `{ estimate, target }` pairs, keeping the learned stretch. Returns the offset change `{ x, y }`. |
| `apply(point)`                                 | The corrected point.                                                                                                        |
| `reset()`                                      | Back to no correction.                                                                                                      |
| `count`                                        | Pairs added since the last reset.                                                                                           |
| `correction`                                   | `{ x: { scale, offset }, y: { scale, offset } }`                                                                            |
| `horizontalReach`                              | `'balanced'`, `'full'`, or a number from 0 to 1; settable.                                                                  |
| `toJSON()` / `ScreenCorrection.fromJSON(data)` | Save it between launches, for example with AsyncStorage or MMKV.                                                            |

`recenter` is for a saved correction used in a later session. Between sessions the estimate mostly shifts (ARKit places the eyes a little differently each time), and a shift needs only one or two dots to measure: show the user a dot or two (for example at 50% across, 35% and 65% down), take the median estimate while they look at each, and pass the pairs. The stretch is kept. On recorded sessions with the iris model (calibrated in one session, used in another): 3.0 cm as saved, 1.45 cm after a 2-dot re-centre, 1.3 cm after a fresh 5-dot calibration. A fresh 5-dot calibration is still the most accurate, because the stretch changes with posture too.
