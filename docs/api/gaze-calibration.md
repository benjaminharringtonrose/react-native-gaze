# GazeCalibration

A fitted per-user model that maps a native feature vector to a normalized screen point. See [How it works](/guide/how-it-works#calibration-ridge-regression) for the math.

## fit

```ts
static fit(
  samples: ReadonlyArray<CalibrationSample>,
  options?: CalibrationFitOptions
): GazeCalibration;
```

| Option | Type | Default | Description |
|---|---|---|---|
| `degree` | `'linear' \| 'quadratic'` | `'quadratic'` | Feature expansion: `[f]` or `[f, f²]`. |
| `regularization` | `number` | `0.01` | Ridge strength, as a fraction of the sample count. |

Samples with an empty or non-finite feature vector are ignored. `fit` **throws** when:

- no usable samples remain
- samples have different feature lengths
- fewer than 3 distinct targets are present

## predict

```ts
predict(features: ReadonlyArray<number>): NormalizedPoint | null;
```

Returns a normalized point, or `null` if the feature length doesn't match the model, or if the result isn't finite.

## toJSON / fromJSON

```ts
toJSON(): SerializedCalibration;
static fromJSON(json: SerializedCalibration): GazeCalibration;
```

The serialized form is plain JSON with a `version` field. `fromJSON` throws on an unsupported version. See [Saving calibrations](/guide/persistence).

## Properties

| Property | Type | Description |
|---|---|---|
| `trainingError` | `number` | RMS distance between predictions and targets on the calibration samples, in normalized units. |
| `sampleCount` | `number` | The number of samples used in the fit. |
| `featureCount` | `number` | The raw feature length the model expects: 6 on iOS, 7 on Android. |

## Types

```ts
type NormalizedPoint = { x: number; y: number };

type CalibrationSample = {
  target: NormalizedPoint;
  features: ReadonlyArray<number>;
};

type SerializedCalibration = {
  version: 1;
  degree: 'linear' | 'quadratic';
  featureCount: number;
  means: number[];
  scales: number[];
  weightsX: number[];
  weightsY: number[];
  interceptX: number;
  interceptY: number;
  trainingError: number;
  sampleCount: number;
};
```
