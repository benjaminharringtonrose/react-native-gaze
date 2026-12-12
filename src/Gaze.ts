import type { EventSubscription } from 'react-native';
import NativeGaze, {
  type NativeGazeDeviceInfo,
  type NativeGazeError,
  type NativeGazeStats,
  type NativeGazeSample,
  type NativeGazeStartOptions,
  type NativeIrisCalibrationResult,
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
export type IrisCalibrationResult = NativeIrisCalibrationResult;
export type GazeDeviceInfo = NativeGazeDeviceInfo;

/** Which eye network the iris model runs with (`Gaze.eyeNetwork()`). */
export type EyeNetworkInfo = {
  /** The training round, e.g. "ft-v8"; "unnamed" for one shipped before names. */
  name: string;
  /** When it was shipped into the app, UTC, e.g. "2026-12-12T03:45Z". */
  shipped: string | null;
  /** How many recorded sessions it was trained on. */
  sessions: number | null;
  /** The first 12 hex digits of its weights' SHA-256. */
  net: string | null;
  /** Bundled with the app, or a research copy in the app's Documents. */
  source: 'bundled' | 'documents';
};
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

  /**
   * Research (iOS): which eye network the iris model runs with: the training
   * round, when it was shipped, how many sessions it learnt from, and a
   * fingerprint of its weights. Null when there is none (Android, no
   * network in the app, not linked). The first call may take a moment: it
   * loads the network if the tracker hasn't yet.
   */
  eyeNetwork(): EyeNetworkInfo | null {
    const json = NativeGaze?.getEyeNetwork() ?? '';
    if (!json) return null;
    try {
      const v = JSON.parse(json) as Partial<EyeNetworkInfo>;
      return {
        name: typeof v.name === 'string' ? v.name : 'unnamed',
        shipped: typeof v.shipped === 'string' ? v.shipped : null,
        sessions: typeof v.sessions === 'number' ? v.sessions : null,
        net: typeof v.net === 'string' ? v.net : null,
        source: v.source === 'documents' ? 'documents' : 'bundled',
      };
    } catch {
      return null;
    }
  },

  /**
   * Research (iOS, `irisModel`): a calibration that adjusts the iris model's
   * own weights to the session, from a few dots. On recorded sessions, after
   * 5 dots: 1.26 cm instead of 1.33 with a per-axis stretch and shift alone.
   * It is fitted to the session (posture, distance): it does not help a later
   * session, so calibrate again rather than re-centring a saved one.
   *
   * Call `start()`, then for each dot `record(x, y)` while the user looks at
   * it and `pause()` before moving on, then `solve()`. The solved adjustment
   * applies at once to every later sample; save `adjustment` and pass it to
   * `set()` to restore it. No-ops (solve: null) on Android and without the
   * native module.
   */
  irisCalibration: {
    start(): void {
      NativeGaze?.irisCalibrationStart();
    },
    record(x: number, y: number): void {
      NativeGaze?.irisCalibrationRecord(x, y);
    },
    pause(): void {
      NativeGaze?.irisCalibrationPause();
    },
    /** Null when too little was recorded; nothing changes then. */
    solve(): IrisCalibrationResult | null {
      return NativeGaze?.irisCalibrationSolve() ?? null;
    },
    /** Restores a saved adjustment; an empty array removes it. */
    set(adjustment: ReadonlyArray<number>): void {
      NativeGaze?.setIrisCalibration(adjustment);
    },
  },

  /**
   * Research (iOS): saves collected data to a folder outside the app, such as
   * one in iCloud Drive that syncs to a Mac. `pick()` shows the folder picker
   * once; the choice is remembered. Without the native module or on Android,
   * `name()` is null and the rest reject.
   */
  exportFolder: {
    /** The folder's name, or null when cancelled. */
    async pick(): Promise<string | null> {
      if (!NativeGaze) throw new Error('Native module not linked.');
      return (await NativeGaze.exportPickFolder()) || null;
    },
    /** The remembered folder's name, or null. */
    name(): string | null {
      return NativeGaze?.exportFolderName() || null;
    },
    clear(): void {
      NativeGaze?.exportClearFolder();
    },
    /** Saves text as <folder>/<fileName>, replacing a file of that name. */
    async writeText(fileName: string, text: string): Promise<void> {
      if (!NativeGaze) throw new Error('Native module not linked.');
      await NativeGaze.exportWriteText(fileName, text);
    },
    /**
     * Moves the eye crops recorded with `eyeCropFile: name` to
     * <folder>/eye-crops/, removing them from the phone. Call after the
     * tracker stops (it waits for the file to be closed).
     */
    async moveEyeCrops(name: string): Promise<void> {
      if (!NativeGaze) throw new Error('Native module not linked.');
      await NativeGaze.exportMoveEyeCrops(name);
    },
  },

  addSampleListener(listener: (sample: GazeSample) => void): EventSubscription {
    return NativeGaze?.onGazeSample(listener) ?? noopSubscription;
  },

  addErrorListener(listener: (error: GazeError) => void): EventSubscription {
    return NativeGaze?.onGazeError(listener) ?? noopSubscription;
  },
};
