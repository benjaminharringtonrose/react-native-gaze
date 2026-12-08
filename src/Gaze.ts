import type { EventSubscription } from 'react-native';
import NativeGaze, {
  type NativeGazeDeviceInfo,
  type NativeGazeError,
  type NativeGazeStats,
  type NativeGazeSample,
  type NativeGazeStartOptions,
} from './NativeGaze';

export type GazeSample = NativeGazeSample;
export type GazeError = NativeGazeError;
/**
 * - `efficient` (default): run the camera no faster than `maxFrameRate`.
 *   Least CPU and battery. On iOS at 30 fps this costs about one extra frame
 *   of latency (measured on an iPhone 17: 7.6 % vs 12.5 % CPU, ~66 vs ~38 ms).
 * - `responsive`: keep the camera at its fastest rate and drop frames down to
 *   `maxFrameRate`. Lowest latency, for apps that draw a live pointer.
 *
 * iOS only for now; Android ignores it.
 */
export type GazeMode = 'efficient' | 'responsive';

export type GazeStartOptions = Omit<
  NativeGazeStartOptions,
  'mode' | 'androidDelegate'
> & {
  mode?: GazeMode;
  /** Android: 'gpu' (default, falls back to the CPU) or 'cpu'. */
  androidDelegate?: 'gpu' | 'cpu';
};
export type GazeStats = NativeGazeStats;
export type GazeDeviceInfo = NativeGazeDeviceInfo;
export type CameraPermissionStatus = 'granted' | 'denied' | 'undetermined';

const LINKING_ERROR =
  'react-native-gaze: the native module is not linked. Rebuild the app after installing (CocoaPods: `pod install`; SwiftPM: `npx react-native spm`). Expo Go is not supported; use a development build.';

function toPermission(value: string): CameraPermissionStatus {
  return value === 'granted' || value === 'denied' ? value : 'undetermined';
}

const noopSubscription: EventSubscription = { remove() {} };

// Several consumers (a useGaze hook, the calibration view) can share the
// tracker; it runs while at least one holds it.
let holders = 0;
let currentStart: Promise<void> | null = null;

export const Gaze = {
  /** True when the native module is linked and the device can track gaze. */
  isSupported(): boolean {
    return NativeGaze?.isSupported() ?? false;
  },

  getCameraPermissionStatus(): CameraPermissionStatus {
    if (!NativeGaze) return 'denied';
    return toPermission(NativeGaze.getCameraPermissionStatus());
  },

  async requestCameraPermission(): Promise<CameraPermissionStatus> {
    if (!NativeGaze) throw new Error(LINKING_ERROR);
    return toPermission(await NativeGaze.requestCameraPermission());
  },

  /**
   * Starts the camera and tracker. Prefer `acquire()` (or `useGaze`) when more
   * than one part of the app may use the tracker at the same time.
   */
  start(options: GazeStartOptions = {}): Promise<void> {
    if (!NativeGaze) return Promise.reject(new Error(LINKING_ERROR));
    return NativeGaze.start(options);
  },

  stop(): Promise<void> {
    if (!NativeGaze) return Promise.resolve();
    return NativeGaze.stop();
  },

  /**
   * Reference-counted start. The tracker stops when every holder has called
   * the returned `release`. The first holder's options win.
   */
  acquire(options: GazeStartOptions = {}): {
    ready: Promise<void>;
    release: () => void;
  } {
    holders += 1;
    if (holders === 1 || currentStart === null) {
      currentStart = Gaze.start(options).catch((e) => {
        currentStart = null;
        throw e;
      });
    }
    const ready = currentStart;
    let released = false;
    return {
      ready,
      release: () => {
        if (released) return;
        released = true;
        holders -= 1;
        if (holders === 0) {
          currentStart = null;
          Gaze.stop().catch(() => {});
        }
      },
    };
  },

  /**
   * Cumulative native counters (frames, CPU, memory). Read twice and diff, or
   * pass both reads to `computePerformance`. Null when not linked.
   */
  getStats(): GazeStats | null {
    return NativeGaze?.getStats() ?? null;
  },

  /**
   * The native clock of sample timestamps, ms. Null when not linked.
   * `Gaze.now() - sample.timestamp` is the sample's age on arrival in JS.
   */
  now(): number | null {
    return NativeGaze?.now() ?? null;
  },

  /** Screen size and density, for converting errors to cm. Null when not linked. */
  getDeviceInfo(): GazeDeviceInfo | null {
    return NativeGaze?.getDeviceInfo() ?? null;
  },

  addSampleListener(listener: (sample: GazeSample) => void): EventSubscription {
    return NativeGaze?.onGazeSample(listener) ?? noopSubscription;
  },

  addErrorListener(listener: (error: GazeError) => void): EventSubscription {
    return NativeGaze?.onGazeError(listener) ?? noopSubscription;
  },
};
