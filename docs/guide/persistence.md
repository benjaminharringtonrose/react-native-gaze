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

`calibration.predict()` returns `null` when the feature vector doesn't match the model. That happens when a model is used on the other platform, or with a different library version that changed the features. `useGaze` then falls back to the uncalibrated estimate.

Store one model per user and per device. Don't sync calibrations between devices: the camera geometry differs.

```ts
const { point } = useGaze({ calibration });
if (point && calibration && !point.calibrated) {
  // The saved model doesn't fit this device or version: recalibrate.
}
```
