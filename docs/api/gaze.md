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

See [`GazeStartOptions`](/api/types#other-types) for `maxFrameRate`, `mode`, `androidDelegate`, `includeRaw` and `eyeCropFile`.

Direct control, without reference counting. Prefer `acquire` when anything else in the app might also use the tracker.

`start` rejects with code `unsupported`, `permission_denied` or `no_activity` (Android), or with a linking error.

## addSampleListener / addErrorListener

```ts
Gaze.addSampleListener((sample: GazeSample) => void): EventSubscription
Gaze.addErrorListener((error: GazeError) => void): EventSubscription
```

Subscribing doesn't start the tracker; combine it with `acquire`. Call `.remove()` on the returned subscription to unsubscribe. See [`GazeSample`](/api/types#gazesample).
