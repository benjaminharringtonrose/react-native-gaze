# Gaze

Low-level control of the native tracker. Most apps only need `isSupported` and `requestCameraPermission`; [`useGaze`](/api/use-gaze) handles the rest.

## isSupported

```ts
Gaze.isSupported(): boolean
```

Returns `true` when the native module is linked and the device can track gaze: a TrueDepth camera on iOS, a front camera on Android. It never throws.

## getCameraPermissionStatus

```ts
Gaze.getCameraPermissionStatus(): 'granted' | 'denied' | 'undetermined'
```

Synchronous. On Android, a permission that has never been granted reports `'undetermined'`.

## requestCameraPermission

```ts
Gaze.requestCameraPermission(): Promise<'granted' | 'denied' | 'undetermined'>
```

Shows the system prompt if needed. Resolves immediately when the outcome is already known.

## acquire

```ts
Gaze.acquire(options?: GazeStartOptions): {
  ready: Promise<void>;
  release: () => void;
}
```

A reference-counted start. The tracker starts with the first holder and stops when the last one calls `release`. `release` is idempotent. If the first start fails, the next `acquire` tries again. `useGaze` and `GazeCalibrationView` use this.

## start / stop

```ts
Gaze.start(options?: GazeStartOptions): Promise<void>
Gaze.stop(): Promise<void>
```

See [`GazeStartOptions`](/api/types#other-types) for `maxFrameRate`, `mode`, `androidDelegate`, `includeRaw`, `eyeCropFile` and `irisModel` (the experimental [iris model](/guide/how-it-works#ios-the-iris-model-experimental)).

Direct control, without reference counting. Prefer `acquire` when anything else in the app might also use the tracker.

`start` rejects with code `unsupported`, `permission_denied` or `no_activity` (Android), or with a linking error.

## addSampleListener / addErrorListener

```ts
Gaze.addSampleListener((sample: GazeSample) => void): EventSubscription
Gaze.addErrorListener((error: GazeError) => void): EventSubscription
```

Subscribing doesn't start the tracker; combine it with `acquire`. Call `.remove()` on the returned subscription to unsubscribe. See [`GazeSample`](/api/types#gazesample).

## irisCalibration

```ts
Gaze.irisCalibration.start(): void
Gaze.irisCalibration.record(x: number, y: number): void
Gaze.irisCalibration.pause(): void
Gaze.irisCalibration.solve(): IrisCalibrationResult | null
Gaze.irisCalibration.set(adjustment: ReadonlyArray<number>): void
```

Research (iOS, with the `irisModel` start option). A calibration that adjusts the iris model's own weights to the session from a few dots, instead of only stretching and shifting its estimate.

Call `start()`. For each dot, call `record(x, y)` (the dot's normalized screen point) while the user looks at it, and `pause()` before moving on. Then call `solve()`. It refits each eye's weights to the recorded frames (22 per axis with the eye network, 17 without it), with a penalty that keeps every weight near the fitted model, and applies the result at once. It returns `{ adjustment, dots }`: `adjustment` is the numbers to save (88 with the eye network, 68 without), and `dots` holds each dot's median estimate with the adjusted model (`x`, `y`, `estimateX`, `estimateY`, `frames`). Seed a [`ScreenCorrection`](/api/screen-correction) with those estimates to keep its shift, stretch and `horizontalReach` on top. `solve()` returns `null`, changing nothing, with fewer than 30 frames or 3 dots.

`set(adjustment)` restores a saved adjustment; an empty array removes it. The adjustment stays applied across `start` and `stop`. It only fits the model weights it was made on, so save it with your app's version of the library.

On 58 recorded sessions (one person, each posture scored by an eye network trained without it, 5 dots): about 0.8 cm after calibration, from about 1.6 cm without. The adjustment is specific to the session's posture and distance: used in a later session it is no better than the shift and stretch alone, so calibrate again rather than re-centring a saved calibration.

On Android every call is a no-op and `solve()` returns `null`.
