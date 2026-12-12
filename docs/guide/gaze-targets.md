# Gaze targets

Camera gaze tracking is accurate to about a centimetre, so a raw gaze point rarely sits exactly on a button. Gaze targets turn that point into something a UI can use: the button **nearest** to it gets the focus.

```tsx
import {
  GazePressable,
  GazeTargetProvider,
  useGaze,
} from 'react-native-gaze';

export function Screen() {
  const { point } = useGaze();
  return (
    <GazeTargetProvider point={point}>
      <GazePressable onPress={play} style={styles.button}>
        <Text>Play</Text>
      </GazePressable>
      <GazePressable onPress={next} style={styles.button}>
        <Text>Next</Text>
      </GazePressable>
    </GazeTargetProvider>
  );
}
```

The provider measures every target inside it and gives the focus to the one nearest the gaze point:

- **Magnetism.** A target can take the focus when the gaze is up to `magnetRadius` (48 dp) from its edge. A small, steady error in the estimate then stops mattering.
- **Hysteresis.** The focused target keeps the focus unless another is `hysteresis` (16 dp) closer, so the focus doesn't flicker between neighbours.
- **A subtle highlight.** The focused target fades in a light wash (300 ms in, 400 ms out). There is no cursor to chase.

On recorded sessions with buttons 3 cm apart, the right button gets the focus about 73% of the time (`benchmarks/analysis/magnet_sim.py`); bigger, further-apart buttons do better.

## Pressing by looking (dwell)

Looking only highlights by default. Set `dwell` on the provider, or on one target, and looking at a target for `dwellMs` (800 ms) presses it. A progress bar fills along the target's bottom edge. If the gaze slips off for less than `graceMs` (200 ms), the dwell carries on. After a dwell presses a target, it won't press it again until the focus has left.

```tsx
<GazeTargetProvider point={point} dwell dwellMs={1000}>
```

`GazePressable` calls its `onPress` without an event when a dwell completes. With a plain `GazeTarget`, pass `onSelect`.

## Your own look

Pass a function as the child of a `GazeTarget` to draw the focus yourself, and set `highlight={false}` to turn off the built-in wash:

```tsx
<GazeTarget onSelect={open} highlight={false}>
  {({ focused, progress }) => (
    <View style={[styles.tile, focused && styles.tileFocused]}>
      <ProgressRing value={progress} />
    </View>
  )}
</GazeTarget>
```

## Covered screens

Wrap a screen in `<GazeTargetGroup disabled>` while a drawer, sheet or modal covers it, so the gaze can't focus what is underneath. Pass `point={null}` (or `enabled={false}`) to the provider while no face is detected or tracking is off.

## Good targets

Targets work best when they are large and well apart: at least 48 dp, with about 16 dp between them. See [Designing for gaze](/guide/design). The full API is in [`GazeTarget`](/api/gaze-target).
