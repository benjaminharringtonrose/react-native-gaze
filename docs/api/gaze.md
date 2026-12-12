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

A reference-counted start. The tracker starts with the first holder and stops when the last one calls `release`. `release` is idempotent. If the first start fails, the next `acquire` tries again. `useGaze` and `useGazeAnimated` use this.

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

## eyeNetwork

```ts
Gaze.eyeNetwork(): EyeNetworkInfo | null
```

Research (iOS): which eye network the iris model runs with, read from the model file itself: `name` (the training round, such as `ft-v8`), `shipped`, `sessions` (how many recorded sessions it was trained on), `net` (a fingerprint of its weights) and `source` (`'bundled'`, or `'documents'` for a research copy in the app's Documents). `null` on Android, without a network, or without the native module. The first call may load the network if the tracker hasn't yet.
