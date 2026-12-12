# GazeTarget

Buttons the gaze can land on. See the [Gaze targets guide](/guide/gaze-targets) for how they work and when to use each option.

```tsx
import {
  GazePressable,
  GazeTarget,
  GazeTargetGroup,
  GazeTargetProvider,
} from 'react-native-gaze';
```

## GazeTargetProvider

Wrap a screen, or the whole app, in it. It measures every `GazeTarget` inside and gives the focus to the one nearest the gaze.

| Prop | Type | Default | |
|---|---|---|---|
| `point` | `GazePoint \| null` | | The gaze point, from `useGaze`. `null`: nothing has the focus. |
| `enabled` | `boolean` | `true` | `false`: no focus, no dwell, no tap samples. |
| `magnetRadius` | `number` | `48` | How far from a target's edge (dp) the gaze can be and still focus it. |
| `hysteresis` | `number` | `16` | The focused target keeps the focus unless another is this much closer (dp). |
| `dwell` | `boolean` | `false` | Press a target by looking at it. Each target can override it. |
| `dwellMs` | `number` | `800` | How long to look to press. |
| `graceMs` | `number` | `200` | How long the focus can leave without cancelling a dwell. |
| `onTapSample` | `(s: GazeTapSample) => void` | | Called on every tap of a target, with the gaze just before it. |
| `tapWindowMs` | `number` | `400` | How far back before the touch the estimate is taken (median). |
| `highlightColor` | `string` | light grey wash | The focused target's highlight. |
| `progressColor` | `string` | darker grey | The dwell progress bar. |

Targets are measured every 250 ms while the provider is active. Off-screen and disabled targets are skipped.

## GazeTarget

One element the gaze can land on. Without a provider above it, it just renders its children.

| Prop | Type | Default | |
|---|---|---|---|
| `onSelect` | `() => void` | | Called when a dwell completes. |
| `dwell` | `boolean` | provider's | Overrides the provider's `dwell` for this target. |
| `disabled` | `boolean` | `false` | The gaze can't focus it. |
| `highlight` | `boolean` | `true` | Show the built-in highlight. |
| `radius` | `number` | `12` | Corner radius of the highlight. |
| `style` | `ViewStyle` | | Style of the wrapping view (layout: flex, margins, alignSelf). |
| `children` | `ReactNode \| (state: GazeTargetState) => ReactNode` | | A function child gets `{ focused, progress }` to draw the focus itself. |

## GazePressable

A `Pressable` that is also a `GazeTarget`. It takes every `Pressable` prop, plus `dwell` and `highlight`. A completed dwell calls `onPress` without an event. Layout styles (position, size, margins, flex) go to the target, the rest to the `Pressable`.

## GazeTargetGroup

```tsx
<GazeTargetGroup disabled={drawerOpen}>{screen}</GazeTargetGroup>
```

Turns off every `GazeTarget` inside it, for example a screen under an open drawer, so the gaze can't focus what is covered.

## Types

```ts
type GazeTargetState = {
  focused: boolean;  // the gaze is on this target (after magnetism)
  progress: number;  // dwell progress, 0..1 (0 when dwell is off)
};

type GazeTapSample = {
  estimate: NormalizedPoint;          // uncorrected estimate just before the touch
  target: NormalizedPoint;            // the tapped target's centre, normalized to the window
  axes: { x: boolean; y: boolean };   // false for an axis on which the target spans over a quarter of the window
};
```

`pickTarget(point, rects, current, magnetRadius, hysteresis)` is the pure function the provider uses to choose the focus, exported for custom layouts and tests.
