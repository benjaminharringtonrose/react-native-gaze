/**
 * Benchmark harness (RFC 0001, milestone 0).
 *
 * Accuracy: shows 13 targets in turn and records the tracker's estimates
 * while the user looks at each one. The uncalibrated estimate is scored raw
 * and smoothed, from the same samples.
 *
 * Performance: measures the app's idle CPU with the tracker stopped, then
 * runs the tracker with the screen static and reports frame rates, CPU,
 * memory and latency.
 *
 * Results can be shared as JSON and are also logged with a BENCHMARK_RESULT
 * prefix, for saving under benchmarks/results/.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  Gaze,
  GazeFilter,
  GazePointer,
  type EyeNetworkInfo,
  type GazeDeviceInfo,
  useGaze,
  useGazeAnimated,
  GazePressable,
  GazeTarget,
} from 'react-native-gaze';
import {
  ReanimatedGazePointer,
  useGazeSharedValue,
} from 'react-native-gaze/reanimated';
import {
  BENCHMARK_TARGETS,
  RAW_FEATURE_NAMES,
  dataCollectionTargets,
  computeAccuracy,
  computePerformance,
  cpuPercent,
  type AccuracyReport,
  type AccuracySample,
  type PerformanceReport,
} from './metrics';
import { eyeNetwork, eyeNetworkLabel } from './eyeNetwork';
import { brandGradient, mono, radius, themedStyles, useColors } from './theme';
import { Button, Page } from './ui';
// The library's root package.json (this example lives in its repo).
const libraryVersion: string = require('../../package.json').version;

const SETTLE_MS = 700;
const RECORD_MS = 1200;
const ACCURACY_FPS = 30;
// Data collection: shorter dwell, more targets. Samples during the settle
// time are kept too (flagged), so the offline analysis can pick its window.
const COLLECT_SETTLE_MS = 600;
const COLLECT_RECORD_MS = 1000;
// Eye-openness collection: each dot is held three times (normal, wide,
// narrow) without moving the eyes, so the fit can tell eyelid shape apart
// from gaze direction. Longer settle: read the prompt, change the eyelids.
const OPENNESS_SETTLE_MS = 1000;
const OPENNESS = ['normal', 'wide', 'narrow'] as const;
const OPENNESS_PROMPT: Record<(typeof OPENNESS)[number], string> = {
  normal: 'relaxed',
  wide: 'eyes WIDE',
  narrow: 'eyes NARROW',
};

const IDLE_MS = 5000;
const LAG_PROBE_MS = 50;
const WARMUP_MS = 3000;
const PERF_MS = 20000;

const COLLECT_LABELS = [
  'Sitting, phone at chest',
  'Sitting, phone at face',
  'Sitting, phone in lap',
  'Standing',
  'Lying down',
  'Phone on table (propped)',
  // Any posture, moving or tilting the phone slowly the whole time: teaches
  // the model to follow phone movement instead of one fixed position.
  'Phone moving',
];

type Scene = 'none' | 'state' | 'animated' | 'reanimated';

type Estimator = 'uncalibrated' | 'uncalibrated+filter';

type Phase =
  | { kind: 'menu' }
  | { kind: 'accuracy-intro' }
  | {
      kind: 'target-run';
      target: { x: number; y: number };
      index: number;
      total: number;
      prompt?: string;
    }
  | { kind: 'collect-intro' }
  | { kind: 'collect-done'; data: CollectRun }
  | { kind: 'accuracy-done'; report: AccuracyRun }
  | { kind: 'perf-run'; step: string; secondsLeft: number; scene: Scene }
  | { kind: 'perf-done'; report: PerformanceRun }
  | { kind: 'error'; message: string };

type Meta = {
  version: 1;
  createdAt: string;
  libraryVersion: string;
  platform: string;
  osVersion: string;
  device: GazeDeviceInfo | null;
  /** The eye network the app ran with (iOS), or null: which model a
   * recording was made with. */
  eyeNetwork: EyeNetworkInfo | null;
};

type AccuracyRun = Meta & {
  kind: 'accuracy';
  settings: { settleMs: number; recordMs: number; maxFrameRate: number };
  results: Partial<Record<Estimator, AccuracyReport>>;
};

/**
 * Raw data for fitting gaze models offline. `samples` rows are
 * [targetIndex, timestampMs, recording (0 settling / 1 fixating),
 *  faceDetected, estimateX, estimateY, faceDistance, openness, ...raw],
 * where openness is the index into `openness` (0 normal, 1 wide, 2 narrow;
 * always 0 in a plain run) and raw follows `rawFeatureNames` (empty without
 * a face).
 */
type CollectRun = Meta & {
  kind: 'collect';
  settings: { settleMs: number; recordMs: number; maxFrameRate: number };
  label: string;
  targets: { x: number; y: number }[];
  /** Per target: the eye openness asked for (index into `openness`). */
  targetOpenness: number[];
  openness: readonly string[];
  columns: string[];
  rawFeatureNames: readonly string[];
  samples: number[][];
  /**
   * Eye crops recorded alongside, if any: Documents/eye-crops/<name>.rngeye
   * in the app's container (joined to `samples` by timestamp).
   */
  eyeCropFile: string | null;
  /** Started with the experimental iris model, and how many face samples
   * it produced (the rest came from the ARKit model). */
  irisModel?: boolean;
  irisSamples?: number;
};

type PerformanceRun = Meta & {
  kind: 'performance';
  settings: {
    maxFrameRate: number;
    androidDelegate: string;
    mode: string;
    scene: Scene;
    idleMs: number;
    warmupMs: number;
    durationMs: number;
  };
  idleCpuPercent: number;
  results: PerformanceReport;
};

function meta(): Meta {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    libraryVersion,
    platform: Platform.OS,
    osVersion: String(Platform.Version),
    device: Gaze.getDeviceInfo(),
    eyeNetwork: eyeNetwork(),
  };
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// High-resolution clock where the runtime has one.
const nowMs = (): number =>
  (globalThis as { performance?: { now(): number } }).performance?.now() ??
  Date.now();

function logResult(result: AccuracyRun | PerformanceRun) {
  // One line, so it can be grepped out of device logs.
  console.log(`BENCHMARK_RESULT ${JSON.stringify(result)}`);
}

export function Benchmark({
  onClose,
  irisModel = false,
  collect = false,
}: {
  onClose: () => void;
  /** Collect runs use the experimental iris model (research). */
  irisModel?: boolean;
  /**
   * The Collect screen (its own drawer item): data collection only, eye crops
   * on by default. Otherwise the benchmark menu (accuracy, performance).
   */
  collect?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const home: Phase = collect ? { kind: 'collect-intro' } : { kind: 'menu' };
  const [phase, setPhase] = useState<Phase>(home);
  const goHome = () => setPhase(home);
  // The eye network learns from the crops, so Collect records them by default.
  const [eyeCrops, setEyeCrops] = useState(collect && Platform.OS === 'ios');
  // Collect saves each run to this folder (e.g. in iCloud Drive, synced to
  // the Mac), eye crops included; null: share by hand.
  const [saveFolder, setSaveFolder] = useState<string | null>(() =>
    Platform.OS === 'ios' ? Gaze.exportFolder.name() : null
  );
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const cancelled = useRef(false);
  useEffect(
    () => () => {
      cancelled.current = true;
    },
    []
  );

  async function chooseSaveFolder() {
    try {
      const name = await Gaze.exportFolder.pick();
      if (name) setSaveFolder(name);
    } catch (e) {
      setSaveStatus(String((e as Error)?.message ?? e));
    }
  }

  // Saves the run to the save folder: the result file, then the eye crops
  // (moved, so they no longer take space on the phone).
  async function saveToFolder(data: CollectRun) {
    const folder = Gaze.exportFolder.name();
    if (!folder) {
      setSaveStatus(null);
      return;
    }
    setSaveStatus(`Saving to ${folder}…`);
    const base =
      data.eyeCropFile ?? `${data.createdAt.replace(/[:.]/g, '-')}-collect`;
    try {
      await Gaze.exportFolder.writeText(`${base}.json`, JSON.stringify(data));
    } catch (e) {
      setSaveStatus(
        `Could not save to ${folder} (${(e as Error)?.message ?? e}). Share the data instead.`
      );
      return;
    }
    if (!data.eyeCropFile) {
      setSaveStatus(`Saved to ${folder}.`);
      return;
    }
    setSaveStatus(`Saved the data to ${folder}; moving the eye crops…`);
    try {
      await Gaze.exportFolder.moveEyeCrops(data.eyeCropFile);
      setSaveStatus(`Saved to ${folder}, with the eye crops (in eye-crops).`);
    } catch (e) {
      setSaveStatus(
        `Saved the data to ${folder}, but not the eye crops (${(e as Error)?.message ?? e}); they stay on this phone.`
      );
    }
  }

  async function runAccuracy() {
    cancelled.current = false;
    const device = Gaze.getDeviceInfo();
    if (!device) {
      setPhase({ kind: 'error', message: 'Native module not linked.' });
      return;
    }

    const estimators: Estimator[] = ['uncalibrated', 'uncalibrated+filter'];
    const recorded: Record<Estimator, AccuracySample[]> = {
      'uncalibrated': [],
      'uncalibrated+filter': [],
    };
    const filter = new GazeFilter();
    // Which target is shown, and whether we are past its settle time.
    const current = { targetIndex: -1, recording: false };

    const sub = Gaze.addSampleListener((s) => {
      if (!s.faceDetected) filter.reset();
      const raw = s.faceDetected ? { x: s.estimateX, y: s.estimateY } : null;
      const smoothed = raw ? filter.next(raw.x, raw.y, s.timestamp) : null;
      if (!current.recording) return;

      const target = BENCHMARK_TARGETS[current.targetIndex]!;
      const base = {
        targetIndex: current.targetIndex,
        target,
        timestamp: s.timestamp,
        faceDistance: s.faceDistance,
      };
      recorded.uncalibrated.push({ ...base, point: raw });
      recorded['uncalibrated+filter'].push({ ...base, point: smoothed });
    });
    const handle = Gaze.acquire({ maxFrameRate: ACCURACY_FPS });

    try {
      await handle.ready;
      for (let i = 0; i < BENCHMARK_TARGETS.length; i++) {
        if (cancelled.current) return;
        current.targetIndex = i;
        current.recording = false;
        setPhase({
          kind: 'target-run',
          target: BENCHMARK_TARGETS[i]!,
          index: i,
          total: BENCHMARK_TARGETS.length,
        });
        await sleep(SETTLE_MS);
        current.recording = true;
        await sleep(RECORD_MS);
        current.recording = false;
      }
    } catch (e) {
      setPhase({ kind: 'error', message: String((e as Error)?.message ?? e) });
      return;
    } finally {
      sub.remove();
      handle.release();
    }

    const results: AccuracyRun['results'] = {};
    for (const estimator of estimators) {
      results[estimator] = computeAccuracy(recorded[estimator], device);
    }
    const report: AccuracyRun = {
      ...meta(),
      kind: 'accuracy',
      settings: {
        settleMs: SETTLE_MS,
        recordMs: RECORD_MS,
        maxFrameRate: ACCURACY_FPS,
      },
      results,
    };
    logResult(report);
    setPhase({ kind: 'accuracy-done', report });
  }

  async function runCollect(
    label: string,
    varyOpenness = false,
    recordEyeCrops = false
  ) {
    cancelled.current = false;
    setSaveStatus(null);
    if (!Gaze.getDeviceInfo()) {
      setPhase({ kind: 'error', message: 'Native module not linked.' });
      return;
    }
    // Openness run: 15 positions, each held normal -> wide -> narrow.
    const positions = varyOpenness
      ? dataCollectionTargets(3, 5, 0.1)
      : dataCollectionTargets();
    const targets = varyOpenness
      ? positions.flatMap((p) => OPENNESS.map(() => p))
      : positions;
    const targetOpenness = targets.map((_, i) =>
      varyOpenness ? i % OPENNESS.length : 0
    );
    const settleMs = varyOpenness ? OPENNESS_SETTLE_MS : COLLECT_SETTLE_MS;
    const samples: number[][] = [];
    const current = { targetIndex: -1, recording: false };
    const round = (v: number) => Math.round(v * 1e5) / 1e5;
    let irisSamples = 0;

    const sub = Gaze.addSampleListener((s) => {
      if (current.targetIndex < 0) return;
      if (s.faceDetected && s.estimator === 'iris') irisSamples++;
      samples.push([
        current.targetIndex,
        round(s.timestamp),
        current.recording ? 1 : 0,
        s.faceDetected ? 1 : 0,
        round(s.estimateX),
        round(s.estimateY),
        round(s.faceDistance),
        targetOpenness[current.targetIndex] ?? 0,
        ...(s.faceDetected && s.raw ? s.raw.map(round) : []),
      ]);
    });
    // Eye crops are written by the tracker to a file on the device; the
    // name ties them to this session.
    const createdAt = new Date().toISOString();
    const eyeCropFile = recordEyeCrops
      ? `${createdAt.replace(/[:.]/g, '-')}-${label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}${varyOpenness ? '-openness' : ''}`
      : null;
    const handle = Gaze.acquire({
      maxFrameRate: ACCURACY_FPS,
      includeRaw: true,
      ...(eyeCropFile ? { eyeCropFile } : {}),
      ...(irisModel ? { irisModel: true } : {}),
    });

    try {
      await handle.ready;
      for (let i = 0; i < targets.length; i++) {
        if (cancelled.current) return;
        current.recording = false;
        current.targetIndex = i;
        setPhase({
          kind: 'target-run',
          target: targets[i]!,
          index: i,
          total: targets.length,
          prompt: varyOpenness
            ? OPENNESS_PROMPT[OPENNESS[targetOpenness[i]!]!]
            : undefined,
        });
        await sleep(settleMs);
        current.recording = true;
        await sleep(COLLECT_RECORD_MS);
      }
      current.targetIndex = -1;
    } catch (e) {
      setPhase({ kind: 'error', message: String((e as Error)?.message ?? e) });
      return;
    } finally {
      sub.remove();
      handle.release();
    }

    const data: CollectRun = {
      ...meta(),
      kind: 'collect',
      settings: {
        settleMs,
        recordMs: COLLECT_RECORD_MS,
        maxFrameRate: ACCURACY_FPS,
      },
      label: varyOpenness ? `${label}, eye openness` : label,
      targets,
      targetOpenness,
      openness: OPENNESS,
      columns: [
        'targetIndex',
        'timestamp',
        'recording',
        'faceDetected',
        'estimateX',
        'estimateY',
        'faceDistance',
        'openness',
      ],
      rawFeatureNames: RAW_FEATURE_NAMES,
      samples,
      eyeCropFile,
      ...(irisModel ? { irisModel, irisSamples } : {}),
    };
    setPhase({ kind: 'collect-done', data });
    await saveToFolder(data);
  }

  async function runPerformance({
    maxFrameRate,
    androidDelegate,
    mode = 'efficient',
    scene = 'none',
  }: {
    maxFrameRate: number;
    androidDelegate?: 'gpu' | 'cpu';
    mode?: 'efficient' | 'responsive';
    scene?: Scene;
  }) {
    cancelled.current = false;
    // The scene mounts once the tracker runs, so its own hooks join the
    // session the harness started (first holder's options win).
    const countdown = async (step: string, ms: number, withScene: boolean) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (cancelled.current) throw new Error('cancelled');
        setPhase({
          kind: 'perf-run',
          step,
          secondsLeft: Math.ceil((end - Date.now()) / 1000),
          scene: withScene ? scene : 'none',
        });
        await sleep(Math.min(1000, end - Date.now()));
      }
    };

    const latencies: number[] = [];
    const arrivals: number[] = [];
    const jsHops: number[] = [];
    const timerLags: number[] = [];
    let collecting = false;
    let lagTimer: ReturnType<typeof setTimeout> | null = null;
    // How late a 50 ms timer fires: a busy JS thread shows up here.
    const scheduleLagProbe = () => {
      const due = nowMs() + LAG_PROBE_MS;
      lagTimer = setTimeout(() => {
        if (!collecting) return;
        timerLags.push(Math.max(0, nowMs() - due));
        scheduleLagProbe();
      }, LAG_PROBE_MS);
    };
    let handle: ReturnType<typeof Gaze.acquire> | null = null;
    const sub = Gaze.addSampleListener((s) => {
      if (!collecting) return;
      arrivals.push(nowMs());
      latencies.push(s.latencyMs);
      const native = Gaze.now();
      if (native != null) jsHops.push(native - (s.timestamp + s.latencyMs));
    });

    try {
      const idleStart = Gaze.getStats();
      await countdown('Measuring idle CPU (tracker off)', IDLE_MS, false);
      const idleEnd = Gaze.getStats();
      if (!idleStart || !idleEnd) throw new Error('Native module not linked.');
      const idleCpuPercent = cpuPercent(idleStart, idleEnd);

      handle = Gaze.acquire(
        androidDelegate
          ? { maxFrameRate, mode, androidDelegate }
          : { maxFrameRate, mode }
      );
      await handle.ready;
      await countdown('Warming up', WARMUP_MS, true);

      const start = Gaze.getStats()!;
      collecting = true;
      scheduleLagProbe();
      await countdown('Measuring (keep your face in view)', PERF_MS, true);
      collecting = false;
      const end = Gaze.getStats()!;

      const report: PerformanceRun = {
        ...meta(),
        kind: 'performance',
        settings: {
          maxFrameRate,
          androidDelegate: androidDelegate ?? 'default',
          mode,
          scene,
          idleMs: IDLE_MS,
          warmupMs: WARMUP_MS,
          durationMs: PERF_MS,
        },
        idleCpuPercent,
        results: computePerformance({
          start,
          end,
          latenciesMs: latencies,
          arrivalsMs: arrivals,
          jsHopMs: jsHops.length === latencies.length ? jsHops : undefined,
          jsTimerLagMs: timerLags,
          idleCpuPercent,
        }),
      };
      logResult(report);
      setPhase({ kind: 'perf-done', report });
    } catch (e) {
      if (!cancelled.current) {
        setPhase({
          kind: 'error',
          message: String((e as Error)?.message ?? e),
        });
      }
    } finally {
      collecting = false;
      if (lagTimer) clearTimeout(lagTimer);
      sub.remove();
      handle?.release();
    }
  }

  switch (phase.kind) {
    case 'menu':
      return (
        <Page title="Benchmark" onClose={onClose}>
          <Text style={styles.body}>
            Accuracy: look at 13 dots in turn (about 25 s). Hold the phone as
            you normally would.
          </Text>
          <Button
            label="Accuracy test"
            onPress={() => setPhase({ kind: 'accuracy-intro' })}
          />
          <Text style={styles.note}>
            Data collection has its own screen: Collect, in the menu.
          </Text>
          <Text style={[styles.body, styles.gap]}>
            Performance: 5 s idle, then 20 s of tracking with the screen static.
            Keep your face in view.
          </Text>
          <Button
            label="Performance test (30 fps)"
            onPress={() => runPerformance({ maxFrameRate: 30 })}
          />
          <Button
            label="Performance test (60 fps)"
            onPress={() => runPerformance({ maxFrameRate: 60 })}
          />
          <Button
            label="Performance test (30 fps, responsive)"
            onPress={() =>
              runPerformance({ maxFrameRate: 30, mode: 'responsive' })
            }
          />
          {Platform.OS === 'android' ? (
            <Button
              label="Performance test (30 fps, CPU only)"
              onPress={() =>
                runPerformance({ maxFrameRate: 30, androidDelegate: 'cpu' })
              }
            />
          ) : null}
          <Text style={[styles.body, styles.gap]}>
            Rendering: the same 30 fps test with a {SCENE_ROWS}-row screen and a
            gaze pointer, drawn through React state (re-renders every sample) or
            Animated (no re-renders).
          </Text>
          <Button
            label="Rendering test: useGaze (state)"
            onPress={() => runPerformance({ maxFrameRate: 30, scene: 'state' })}
          />
          <Button
            label="Rendering test: useGazeAnimated"
            onPress={() =>
              runPerformance({ maxFrameRate: 30, scene: 'animated' })
            }
          />
          <Button
            label="Rendering test: Reanimated"
            onPress={() =>
              runPerformance({ maxFrameRate: 30, scene: 'reanimated' })
            }
          />
        </Page>
      );

    case 'accuracy-intro':
      return (
        <Page title="Accuracy test" onClose={goHome}>
          <Text style={styles.body}>
            A dot appears 13 times. Look straight at it until it moves. Keep
            your head still and the phone at your usual distance.
          </Text>
          <Button label="Start" onPress={runAccuracy} />
        </Page>
      );

    case 'collect-intro':
      return (
        <Page title="Collect" onClose={collect ? onClose : goHome}>
          <Text style={styles.body}>
            Recordings for the eye network: look at 35 dots (about 1 min) and
            share the raw tracker data. Pick the posture that matches how you
            hold the phone.
          </Text>
          <Text style={styles.body}>
            A dot appears 35 times. Look straight at its center until it moves.
            Move your eyes, not your head. The run then saves to the save
            folder, or share the file (AirDrop to your Mac works well; it is
            about 1 MB).
          </Text>
          {Platform.OS === 'ios' ? (
            <>
              <Text style={styles.body}>
                {saveFolder
                  ? `Each run saves to “${saveFolder}”, eye crops included.`
                  : 'Choose a folder (for example in iCloud Drive, which syncs to your Mac) and each run saves there by itself, eye crops included.'}
              </Text>
              <Button
                label={saveFolder ? 'Change save folder' : 'Choose save folder'}
                onPress={chooseSaveFolder}
              />
              {saveStatus && phase.kind === 'collect-intro' ? (
                <Text style={styles.note}>{saveStatus}</Text>
              ) : null}
              <Text style={styles.note}>
                {eyeNetworkLabel() ?? 'No eye network in this build.'}
              </Text>
            </>
          ) : null}
          {Platform.OS === 'ios' ? (
            <GazeTarget onSelect={() => setEyeCrops(!eyeCrops)} radius={8}>
              <View style={styles.switchRow}>
                <Switch
                  value={eyeCrops}
                  onValueChange={setEyeCrops}
                  trackColor={{ true: colors.brand3, false: colors.bgMute }}
                  ios_backgroundColor={colors.bgMute}
                />
                <Text style={styles.body}>Record eye crops (research)</Text>
              </View>
            </GazeTarget>
          ) : null}
          {eyeCrops ? (
            <Text style={styles.note}>
              Also records images of your eyes from every frame (about 66 MB per
              run).{' '}
              {saveFolder
                ? 'They move to the save folder after the run.'
                : 'They stay on this phone (Documents/eye-crops) and are not in the shared file; copy them off with Finder or devicectl.'}
            </Text>
          ) : null}
          {COLLECT_LABELS.map((label) => (
            <Button
              key={label}
              label={label}
              onPress={() => runCollect(label, false, eyeCrops)}
            />
          ))}
          <Text style={styles.note}>
            Phone moving: in any posture, keep looking at each dot while you
            slowly move, tilt or shift the phone throughout the run.
          </Text>
          <Text style={styles.body}>
            Eye openness (about 1.5 min): 15 dots, each held three times. Keep
            looking at the dot and change only your eyelids as the label says:
            relaxed, eyes wide, eyes narrow (a squint).
          </Text>
          <Button
            label="Eye openness, phone at face"
            onPress={() => runCollect('Sitting, phone at face', true, eyeCrops)}
          />
        </Page>
      );

    case 'collect-done': {
      const { data } = phase;
      const withFace = data.samples.filter((r) => r[3] === 1).length;
      return (
        <Page title="Data collected" onClose={goHome}>
          <Text style={styles.body}>
            {data.label}: {data.samples.length} samples, {withFace} with a face.
          </Text>
          {saveStatus ? (
            <Text style={styles.body}>{saveStatus}</Text>
          ) : data.eyeCropFile ? (
            <Text style={styles.note}>
              Eye crops: Documents/eye-crops/{data.eyeCropFile}.rngeye on this
              phone.
            </Text>
          ) : null}
          <Button
            label="Share data"
            onPress={() =>
              Share.share({
                title: `gaze-data-${data.createdAt}.json`,
                message: JSON.stringify(data),
              })
            }
          />
        </Page>
      );
    }

    case 'target-run':
      return (
        <TargetScreen
          target={phase.target}
          index={phase.index}
          total={phase.total}
          prompt={phase.prompt}
          onCancel={() => {
            cancelled.current = true;
            goHome();
          }}
        />
      );

    case 'accuracy-done':
      return (
        <Page title="Accuracy" onClose={goHome}>
          <DeviceLine report={phase.report} />
          {Object.entries(phase.report.results).map(([name, r]) => (
            <AccuracyRow key={name} name={name} report={r!} />
          ))}
          <ShareButton report={phase.report} />
        </Page>
      );

    case 'perf-run':
      return (
        <View style={[styles.page, styles.centered]}>
          {phase.scene === 'state' ? <StateScene /> : null}
          {phase.scene === 'animated' ? <AnimatedScene /> : null}
          {phase.scene === 'reanimated' ? <ReanimatedScene /> : null}
          <Text style={styles.title}>{phase.step}</Text>
          <Text style={styles.big}>{phase.secondsLeft}</Text>
          <Button
            label="Cancel"
            onPress={() => {
              cancelled.current = true;
              goHome();
            }}
          />
        </View>
      );

    case 'perf-done': {
      const r = phase.report.results;
      return (
        <Page title="Performance" onClose={goHome}>
          <DeviceLine report={phase.report} />
          <Metric label="Backend" value={r.backend} />
          <Metric label="Camera format" value={r.videoFormat || '—'} />
          <Metric
            label="Camera / analyzed / emitted fps"
            value={`${f(r.cameraFps, 1)} / ${f(r.processedFps, 1)} / ${f(r.emittedFps, 1)}`}
          />
          <Metric label="Face in view" value={pct(r.faceRate)} />
          <Metric
            label="CPU (process, % of one core)"
            value={f(r.cpuPercent, 1)}
          />
          <Metric
            label="CPU idle baseline"
            value={f(phase.report.idleCpuPercent, 1)}
          />
          <Metric
            label="CPU added by tracking"
            value={
              r.trackerCpuPercent == null ? '—' : f(r.trackerCpuPercent, 1)
            }
          />
          <Metric label="Memory" value={`${f(r.memoryMb, 0)} MB`} />
          <Metric
            label="Native latency p50 / p95 / max"
            value={`${f(r.latencyP50Ms, 1)} / ${f(r.latencyP95Ms, 1)} / ${f(r.latencyMaxMs, 1)} ms`}
          />
          <Metric
            label="Stages: delivery / our code (mean)"
            value={`${f(r.deliveryMeanMs, 1)} / ${f(r.processingMeanMs, 2)} ms`}
          />
          <Metric
            label="Native → JS hop p50 / p95"
            value={`${f(r.jsHopP50Ms, 1)} / ${f(r.jsHopP95Ms, 1)} ms`}
          />
          <Metric
            label="End to end p50 / p95"
            value={`${f(r.endToEndP50Ms, 1)} / ${f(r.endToEndP95Ms, 1)} ms`}
          />
          <Metric
            label="JS interval p50 / p95"
            value={`${f(r.intervalP50Ms, 1)} / ${f(r.intervalP95Ms, 1)} ms`}
          />
          <Metric label="Stutters (>1.5× median)" value={pct(r.stutterRate)} />
          <Metric
            label="JS timer lag p50 / p95"
            value={`${f(r.jsTimerLagP50Ms, 1)} / ${f(r.jsTimerLagP95Ms, 1)} ms`}
          />
          <Metric label="Scene" value={phase.report.settings.scene} />
          <ShareButton report={phase.report} />
        </Page>
      );
    }

    case 'error':
      return (
        <Page title="Benchmark failed" onClose={goHome}>
          <Text style={styles.error}>{phase.message}</Text>
        </Page>
      );
  }
}

// A stand-in for a real screen: enough views that re-rendering it costs
// something, as an app screen holding gaze state would.
const SCENE_ROWS = 120;
const ROW_KEYS = Array.from({ length: SCENE_ROWS }, (_, i) => i);

function Rows() {
  const styles = useStyles();
  return (
    <View style={styles.rows}>
      {ROW_KEYS.map((i) => (
        <View key={i} style={styles.row}>
          <View style={styles.rowIcon} />
          <Text style={styles.rowText}>Item {i}</Text>
          <Text style={styles.rowDetail}>{(i * 37) % 100}%</Text>
        </View>
      ))}
    </View>
  );
}

/** Holds the point in React state: the whole screen re-renders per sample. */
function StateScene() {
  const { point, faceDetected } = useGaze();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rows />
      <GazePointer point={point} visible={faceDetected} />
    </View>
  );
}

/** Moves the pointer through Animated: the screen renders once. */
function AnimatedScene() {
  const { position, faceDetected } = useGazeAnimated();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rows />
      <GazePointer position={position} visible={faceDetected} />
    </View>
  );
}

/** Moves the pointer on the UI thread through Reanimated shared values. */
function ReanimatedScene() {
  const { x, y, faceDetected } = useGazeSharedValue();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rows />
      <ReanimatedGazePointer x={x} y={y} visible={faceDetected} />
    </View>
  );
}

function TargetScreen({
  target,
  index,
  total,
  onCancel,
  prompt,
}: {
  target: { x: number; y: number };
  index: number;
  total: number;
  /** Instruction shown just below the dot. */
  prompt?: string;
  onCancel: () => void;
}) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const size = 28;
  return (
    <View style={styles.targetScreen}>
      <View
        style={[
          styles.target,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            left: target.x * width - size / 2,
            top: target.y * height - size / 2,
          },
        ]}
      >
        <View style={styles.targetCenter} />
      </View>
      {prompt ? (
        <Text
          style={[
            styles.prompt,
            {
              top: target.y * height + (target.y > 0.85 ? -size - 24 : size),
              left: target.x * width - 60,
            },
          ]}
        >
          {prompt}
        </Text>
      ) : null}
      <Text style={styles.progress}>
        {index + 1} / {total}
      </Text>
      <GazePressable style={styles.cancel} onPress={onCancel}>
        <Text style={styles.cancelText}>Cancel</Text>
      </GazePressable>
    </View>
  );
}

function AccuracyRow({
  name,
  report,
}: {
  name: string;
  report: AccuracyReport;
}) {
  const styles = useStyles();
  const o = report.overall;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{name}</Text>
      <Metric
        label="Mean / median / p95 error"
        value={`${f(o.meanCm, 2)} / ${f(o.medianCm, 2)} / ${f(o.p95Cm, 2)} cm`}
      />
      <Metric
        label={`Mean error (${report.distanceSource} ${f(report.distanceCm, 0)} cm away)`}
        value={`${f(o.meanDeg, 1)}°`}
      />
      <Metric label="Bias (systematic)" value={`${f(o.biasCm, 2)} cm`} />
      <Metric
        label="Precision (RMS jitter)"
        value={`${f(o.precisionRmsCm, 3)} cm`}
      />
      <Metric
        label="Face in view"
        value={`${pct(o.faceRate)} of ${o.samples} samples`}
      />
    </View>
  );
}

function DeviceLine({ report }: { report: Meta }) {
  const styles = useStyles();
  const d = report.device;
  return (
    <Text style={styles.small}>
      {d?.model ?? 'unknown'} · {report.platform} {report.osVersion} · v
      {report.libraryVersion} ·{' '}
      {d ? `${f(d.pointsPerInch, 0)} pt/in (${d.pointsPerInchSource})` : ''}
    </Text>
  );
}

function ShareButton({ report }: { report: AccuracyRun | PerformanceRun }) {
  return (
    <Button
      label="Share JSON"
      onPress={() => Share.share({ message: JSON.stringify(report, null, 2) })}
    />
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const f = (v: number, digits: number) =>
  Number.isFinite(v) ? v.toFixed(digits) : '—';
const pct = (v: number) => `${Math.round(v * 100)}%`;

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.bg },
    centered: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 12,
    },
    title: { fontSize: 20, fontWeight: '600', color: colors.text1 },
    big: {
      fontSize: 56,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      color: colors.brand1,
    },
    body: { fontSize: 15, color: colors.text1, lineHeight: 22 },
    note: { fontSize: 13, color: colors.text2, lineHeight: 19 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginVertical: 6,
    },
    small: { fontSize: 12, color: colors.text2, fontFamily: mono },
    gap: { marginTop: 16 },
    error: { color: colors.red },
    link: { color: colors.brand1, fontSize: 16 },
    card: {
      backgroundColor: colors.bgSoft,
      borderRadius: radius.md,
      padding: 16,
      gap: 6,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: '600',
      marginBottom: 4,
      color: colors.text1,
    },
    metric: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    metricLabel: { fontSize: 13, color: colors.text2, flexShrink: 1 },
    metricValue: {
      fontSize: 13,
      fontWeight: '600',
      fontFamily: mono,
      color: colors.text1,
    },
    targetScreen: { flex: 1, backgroundColor: colors.bgAlt },
    rows: { paddingTop: 60, opacity: 0.25 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 6,
      paddingHorizontal: 12,
      gap: 6,
    },
    rowIcon: {
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.text3,
    },
    rowText: { fontSize: 5, flex: 1, color: colors.text2 },
    rowDetail: { fontSize: 5, color: colors.text2 },
    target: {
      position: 'absolute',
      experimental_backgroundImage: brandGradient,
      alignItems: 'center',
      justifyContent: 'center',
    },
    targetCenter: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.white,
    },
    prompt: {
      position: 'absolute',
      width: 120,
      textAlign: 'center',
      color: colors.text1,
      fontSize: 15,
      fontWeight: '600',
    },
    progress: {
      position: 'absolute',
      bottom: 20,
      alignSelf: 'center',
      color: colors.text3,
      fontSize: 13,
    },
    // Bottom corner, clear of the targets at 10 % from the edges.
    cancel: { position: 'absolute', bottom: 12, right: 16, padding: 8 },
    cancelText: { color: colors.brand1, fontSize: 15, fontWeight: '500' },
  })
);
