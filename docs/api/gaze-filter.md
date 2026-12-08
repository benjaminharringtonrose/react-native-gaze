# GazeFilter

A 2D [One Euro filter](https://gery.casiez.net/1euro/). `useGaze` uses it internally; it's exported for your own signals, such as raw samples or the head position.

```ts
const filter = new GazeFilter({ minCutoff: 1, beta: 0.3 });
const smoothed = filter.next(x, y, timestampMs);
filter.reset();
```

## Options

| Option | Default | Effect |
|---|---|---|
| `minCutoff` | `1.0` Hz | The cutoff when the signal is still. Lower values remove more jitter but add lag at rest. |
| `beta` | `0.3` | How fast the cutoff rises with speed. Higher values give less lag during fast movement. |
| `derivativeCutoff` | `1.0` Hz | Smoothing of the speed estimate itself. Rarely worth changing. |

## Tuning

1. Set `beta = 0`, then lower `minCutoff` until a steady gaze stops jittering.
2. Raise `beta` until quick glances no longer lag.

## Behavior

- The first sample passes through unchanged.
- A gap of more than **500 ms** between samples resets the filter, so the output jumps to the new position instead of drifting in from the old one.
- Timestamps are in milliseconds and should increase.
