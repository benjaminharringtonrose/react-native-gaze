# Dwell selection

**Dwell selection** means choosing something by looking at it for a moment. It is the standard way to "click" with your eyes, and the main building block for gaze-driven accessibility. The [demo on the home page](/#try-it-in-your-browser) shows it in action.

::: tip Built in
[Gaze targets](/guide/gaze-targets) do dwell selection for you: wrap buttons in `GazePressable` and set `dwell` on the `GazeTargetProvider`. They also snap the gaze to the nearest target, which makes small errors in the estimate matter much less. The hook below shows how to build it yourself.
:::

## A `useDwell` hook

Register the screen rectangles of your targets, then check which one the gaze is in on every sample:

```tsx
import { useCallback, useRef, useState } from 'react';
import { useGaze, type GazeCalibration } from 'react-native-gaze';

type Rect = { x: number; y: number; width: number; height: number };

export function useDwell(
  calibration: GazeCalibration | null,
  onSelect: (id: string) => void,
  dwellMs = 900
) {
  const targets = useRef(new Map<string, Rect>());
  const current = useRef<{ id: string; since: number } | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const register = useCallback(
    (id: string) => (rect: Rect | null) => {
      if (rect) targets.current.set(id, rect);
      else targets.current.delete(id);
    },
    []
  );

  useGaze({
    calibration,
    trackState: false,
    onGaze: (p) => {
      let hit: string | null = null;
      for (const [id, r] of targets.current) {
        if (p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height) {
          hit = id;
          break;
        }
      }
      const now = p.timestamp;
      if (hit !== current.current?.id) {
        current.current = hit ? { id: hit, since: now } : null;
        setFocused(hit);
        setProgress(0);
        return;
      }
      if (!hit || !current.current) return;
      const elapsed = now - current.current.since;
      setProgress(Math.min(1, elapsed / dwellMs));
      if (elapsed >= dwellMs) {
        onSelect(hit);
        current.current = { id: hit, since: now + 600 }; // cool-down
      }
    },
  });

  return { register, focused, progress };
}
```

Measure targets with `measureInWindow`, so their coordinates match the gaze point's:

```tsx
function GazeButton({ id, label, register, focused, progress }) {
  const ref = useRef<View>(null);
  return (
    <View
      ref={ref}
      onLayout={() =>
        ref.current?.measureInWindow((x, y, width, height) =>
          register(id)({ x, y, width, height })
        )
      }
      style={[styles.button, focused === id && styles.focused]}
    >
      <Text>{label}</Text>
      {focused === id && <ProgressRing value={progress} />}
    </View>
  );
}
```

## Good defaults

| Setting | Recommendation |
|---|---|
| Dwell time | 800–1,000 ms. Shorter fires by accident (the "Midas touch" problem); longer tires the user. |
| Feedback | Always show progress, so the user knows a selection is coming and can look away to cancel. |
| Cool-down | 500 ms or more after a selection before the same target can fire again. |
| Target size | See [Designing for gaze](/guide/design). |
| Margins | Treat the gaze as being within a target for a short time after it leaves (about 100 ms). This stops jitter at the edges from resetting the timer. |
