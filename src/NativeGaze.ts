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
   * on iOS (geometric projection of the ARKit gaze ray); rough on Android.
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
};

export type NativeGazeError = {
  code: string;
  message: string;
};

export type NativeGazeStartOptions = {
  /** Upper bound on emitted samples per second. Default 30. */
  maxFrameRate?: number;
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

  readonly onGazeSample: CodegenTypes.EventEmitter<NativeGazeSample>;
  readonly onGazeError: CodegenTypes.EventEmitter<NativeGazeError>;
}

// `get` rather than `getEnforcing` so importing the library never throws (web,
// tests, a build without the native module); `Gaze.isSupported()` reports it.
export default TurboModuleRegistry.get<Spec>('RNGaze');
