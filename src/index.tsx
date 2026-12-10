export {
  Gaze,
  type CameraPermissionStatus,
  type GazeDeviceInfo,
  type GazeError,
  type GazeMode,
  type GazeSample,
  type GazeStats,
  type IrisCalibrationResult,
  type GazeStartOptions,
} from './Gaze';
export {
  useGaze,
  type GazePoint,
  type GazeStatus,
  type UseGazeOptions,
  type UseGazeResult,
} from './useGaze';
export {
  useGazeAnimated,
  type UseGazeAnimatedOptions,
  type UseGazeAnimatedResult,
} from './useGazeAnimated';
export {
  GazeCalibration,
  type CalibrationFitOptions,
  type CalibrationSample,
  type NormalizedPoint,
  type SerializedCalibration,
} from './calibration';
export { GazeFilter, type SmoothingOptions } from './filter';
export {
  GazeCalibrationView,
  DEFAULT_CALIBRATION_TARGETS,
  type GazeCalibrationViewProps,
} from './GazeCalibrationView';
export { GazePointer, type GazePointerProps } from './GazePointer';
export {
  BENCHMARK_TARGETS,
  RAW_FEATURE_NAMES,
  dataCollectionTargets,
  computeAccuracy,
  computePerformance,
  cpuPercent,
  normalizedToCm,
  percentile,
  type AccuracyOptions,
  type AccuracyReport,
  type AccuracySample,
  type ErrorSummary,
  type PerformanceInput,
  type PerformanceReport,
  type ScreenGeometry,
  type TargetAccuracy,
} from './benchmark';
export {
  ImplicitCalibration,
  observeTouch,
  type ImplicitCalibrationOptions,
  type HorizontalReach,
  type ImplicitObservationResult,
  type SerializedImplicitCalibration,
} from './implicitCalibration';
