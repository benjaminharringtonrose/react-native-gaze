# Saving calibrations

A fitted model is a small plain-JSON object (well under 1 KB), so any storage works.

## AsyncStorage

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GazeCalibration } from 'react-native-gaze';

const KEY = 'gaze-calibration';

export async function saveCalibration(calibration: GazeCalibration) {
  await AsyncStorage.setItem(KEY, JSON.stringify(calibration.toJSON()));
}

export async function loadCalibration(): Promise<GazeCalibration | null> {
  const json = await AsyncStorage.getItem(KEY);
  if (!json) return null;
  try {
    return GazeCalibration.fromJSON(JSON.parse(json));
  } catch {
    return null; // corrupt or from an incompatible version
  }
}
```

## MMKV

```ts
import { MMKV } from 'react-native-mmkv';
const storage = new MMKV();

storage.set('gaze-calibration', JSON.stringify(calibration.toJSON()));
const restored = GazeCalibration.fromJSON(
  JSON.parse(storage.getString('gaze-calibration')!)
);
```

## When a saved model no longer fits

`calibration.predict()` returns `null` when the feature vector doesn't match the model, for example when a model is used on the other platform. `useGaze` then falls back to the uncalibrated estimate.

A library update can also change what the features mean without changing their number, and then the model gives wrong points without any warning. **0.2 did this on iOS**: calibrations saved with 0.1.x must be discarded. Store the library version with each saved model and recalibrate when it changes.

Store one model per user and per device. Don't sync calibrations between devices: the camera geometry differs.

```ts
const { point } = useGaze({ calibration });
if (point && calibration && !point.calibrated) {
  // The saved model doesn't fit this device or version: recalibrate.
}
```

## Saving a screen correction

[`ScreenCorrection`](/api/screen-correction) saves the same way:

```ts
await AsyncStorage.setItem('gaze-correction', JSON.stringify(correction.toJSON()));

const json = await AsyncStorage.getItem('gaze-correction');
const correction = json
  ? ScreenCorrection.fromJSON(JSON.parse(json))
  : new ScreenCorrection();
```

Re-centre it with one or two dots in a later session (`recenter`). Like a calibration model, keep one per user and per device.
