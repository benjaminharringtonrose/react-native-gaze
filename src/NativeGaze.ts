import {
  TurboModuleRegistry,
  type CodegenTypes,
  type TurboModule,
} from 'react-native';

/**
 * One raw sample from the native tracker. Everything here is uncalibrated:
 * the JS layer turns it into a screen point (see `GazeCalibration`).
 */
export type NativeGazeSample = {
  /** Milliseconds, monotonic clock of the native tracker. */
  timestamp: number;
  /** False when no face is in view; every other field is then meaningless. */
  faceDetected: boolean;
  /**
   * Native best guess of the gaze point, normalized to the screen
   * (0,0 = top-left, 1,1 = bottom-right, portrait). Usable without calibration
   * on iOS (a head + eye model fitted to recorded sessions; see
   * benchmarks/README.md); rough on Android.
   */
  estimateX: number;
  estimateY: number;
  /**
   * Feature vector fed to the calibration regression. Its length and meaning
   * are platform-specific but constant for a given platform.
   */
  features: ReadonlyArray<number>;
  /** Head orientation in radians, relative to looking straight at the screen. */
  headYaw: number;
  headPitch: number;
  headRoll: number;
  /** Eye closure, 0 (open) to 1 (closed). */
  leftEyeBlink: number;
  rightEyeBlink: number;
  /** Distance from the camera to the face in meters, or -1 when unknown. */
  faceDistance: number;
  /**
   * Milliseconds the native pipeline spent on this frame, up to the moment it
   * was handed to JS. iOS: from camera capture (ARKit frame timestamp).
   * Android: from the frame reaching the analyzer.
   */
  latencyMs: number;
  /**
   * Research data, present only when started with `includeRaw: true` (iOS).
   * Raw tracker signals in a fixed order; see `RAW_FEATURE_NAMES` in
   * example/src/metrics.ts.
   */
  raw?: ReadonlyArray<number>;
  /**
   * iOS: which model produced `estimateX`/`estimateY`: 'arkit' (the head +
   * eye model) or 'iris' (the experimental iris model; see `irisModel`).
   */
  estimator?: string;
};

/** Cumulative counters since the module loaded. Diff two reads for rates. */
export type NativeGazeStats = {
  /** Native monotonic clock, milliseconds. */
  uptimeMs: number;
  /** Frames delivered by the camera / ARKit. */
  cameraFrames: number;
  /** Frames that passed the frame-rate cap and were analyzed. */
  processedFrames: number;
  /** Samples sent to JS. */
  emittedSamples: number;
  /** Emitted samples with a face. */
  faceSamples: number;
  /** CPU time used by the whole process (all threads), milliseconds. */
  cpuTimeMs: number;
  /** Process memory (iOS: physical footprint, Android: resident set), bytes. */
  memoryBytes: number;
  /** What runs the face model: 'arkit', 'mediapipe-cpu' or 'mediapipe-gpu'. */
  backend: string;
  /** Camera format in use, e.g. "1280x720@30", or "" when not running. */
  videoFormat: string;
  /**
   * Sum over analyzed frames of the time from capture (iOS) / analyzer
   * receipt (Android) until our per-frame code starts, ms. Divide the change
   * by the change in processedFrames for a mean.
   */
  deliveryMsSum: number;
  /** Sum over analyzed frames of our own per-frame processing time, ms. */
  processingMsSum: number;
};

/** Facts about the device the benchmark needs to report errors in cm. */
export type NativeGazeDeviceInfo = {
  /** Hardware model identifier, e.g. "iPhone18,1" or "Google Pixel 7a". */
  model: string;
  /** Portrait screen size in points (iOS) / dp (Android). */
  screenWidth: number;
  screenHeight: number;
  /** Physical density of the screen in points (dp) per inch. */
  pointsPerInch: number;
  /** Where pointsPerInch came from: 'display' (OS-reported) or 'estimate'. */
  pointsPerInchSource: string;
  /** Camera formats the tracker can use, comma-separated (iOS), or "". */
  videoFormats: string;
};

export type NativeGazeError = {
  code: string;
  message: string;
};

export type NativeGazeStartOptions = {
  /** Upper bound on emitted samples per second. Default 30. */
  maxFrameRate?: number;
  /**
   * 'efficient' (default) or 'responsive'. See `GazeStartOptions` in Gaze.ts.
   */
  mode?: string;
  /**
   * Android only: 'gpu' (default) runs MediaPipe on the GPU when the device
   * supports it, falling back to the CPU; 'cpu' forces the CPU.
   * `Gaze.getStats().backend` reports which one is running.
   */
  androidDelegate?: string;
  /**
   * Attach raw tracker signals to every sample (`NativeGazeSample.raw`).
   * For collecting data to develop gaze models; costs an extra array per
   * sample. iOS only for now. Default false.
   */
  includeRaw?: boolean;
  /**
   * Research only (iOS): record both eyes, cut out of every camera frame
   * with a face, to `Documents/eye-crops/<eyeCropFile>.rngeye` in the app's
   * container. This stores images of the user's eyes on the device (about
   * 0.5 MB per second); nothing is sent anywhere. For developing image-based
   * gaze models (RFC 0002). Unset (default): off.
   */
  eyeCropFile?: string;
  /**
   * Experimental (iOS): add the iris centre, found in each eye crop by
   * MediaPipe's iris_landmark network, to the built-in gaze model (RFC 0002),
   * plus the estimates of a small eye-image network (benchmarks/data/eye-net)
   * as more inputs. Both networks are bundled; a copy at
   * `Documents/iris_landmark.mlpackage` or `Documents/eye_gaze.mlpackage` in
   * the app's container replaces the bundled one. If the iris network can't
   * load, the usual model runs; `NativeGazeSample.estimator` says which ran.
   * Calibrations made with one model do not carry over to another.
   * Default false.
   */
  irisModel?: boolean;
};

/** One calibration dot, as the adjusted iris model now sees it. */
export type NativeIrisCalibrationDot = {
  /** The dot, normalized to the screen. */
  x: number;
  y: number;
  /** Median estimate over the dot's frames with the adjusted model. */
  estimateX: number;
  estimateY: number;
  frames: number;
};

export type NativeIrisCalibrationResult = {
  /**
   * The adjustment to the iris model's weights (68 numbers, or 88 with the
   * eye network); save it.
   */
  adjustment: ReadonlyArray<number>;
  dots: ReadonlyArray<NativeIrisCalibrationDot>;
};

export interface Spec extends TurboModule {
  /** Whether this device can run the tracker (iOS: TrueDepth camera). */
  isSupported(): boolean;
  /** 'granted' | 'denied' | 'undetermined' */
  getCameraPermissionStatus(): string;
  /** Resolves to 'granted' | 'denied' | 'undetermined'. */
  requestCameraPermission(): Promise<string>;
  start(options: NativeGazeStartOptions): Promise<void>;
  stop(): Promise<void>;
  getStats(): NativeGazeStats;
  /**
   * The native monotonic clock in ms: the clock of `timestamp`. With
   * `timestamp + latencyMs` it gives the time a sample spent reaching JS.
   */
  now(): number;
  getDeviceInfo(): NativeGazeDeviceInfo;
  /**
   * iOS: the eye network the iris model runs with, as JSON (see
   * `Gaze.eyeNetwork`), or '' when there is none. Android: ''.
   */
  getEyeNetwork(): string;

  /**
   * Research (iOS, iris model): the 5-dot calibration adjusts the iris
   * model's weights to the session. Start drops recorded frames; between
   * record (the point the user looks at) and pause, the iris model's frames
   * are kept for that dot. Solve fits and applies the adjustment, or returns
   * null (changing nothing) when too little was recorded. Android: no-ops,
   * solve returns null.
   */
  irisCalibrationStart(): void;
  irisCalibrationRecord(x: number, y: number): void;
  irisCalibrationPause(): void;
  irisCalibrationSolve(): NativeIrisCalibrationResult | null;
  /** Applies a saved adjustment; an empty array removes it. */
  setIrisCalibration(adjustment: ReadonlyArray<number>): void;

  /**
   * Research (iOS): a folder outside the app (e.g. in iCloud Drive) that
   * collected data is saved to, picked once with the system folder picker.
   * Pick resolves to the folder's name, or '' when cancelled. Name: '' when
   * none. Write saves text as <folder>/<name>; move moves
   * Documents/eye-crops/<name>.rngeye to <folder>/eye-crops/ once the
   * tracker has closed it. Android: name '', the others reject.
   */
  exportPickFolder(): Promise<string>;
  exportFolderName(): string;
  exportClearFolder(): void;
  exportWriteText(name: string, text: string): Promise<void>;
  exportMoveEyeCrops(name: string): Promise<void>;

  readonly onGazeSample: CodegenTypes.EventEmitter<NativeGazeSample>;
  readonly onGazeError: CodegenTypes.EventEmitter<NativeGazeError>;
}

// `get` rather than `getEnforcing` so importing the library never throws (web,
// tests, a build without the native module); `Gaze.isSupported()` reports it.
export default TurboModuleRegistry.get<Spec>('RNGaze');
