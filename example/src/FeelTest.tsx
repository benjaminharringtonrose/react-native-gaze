/**
 * Feel test: targets appear one at a time with the gaze dot shown, and the
 * test scores the dot the user sees (feel.ts): error, jitter, jumps while
 * holding still, time to settle, reach at the edges, plus a 1–5 rating.
 * Runs are kept on the device (last RUNS_KEPT) so a candidate build can be
 * compared with the one before, and logged with a BENCHMARK_RESULT prefix.
 *
 * It needs the app's live point (useGaze with the app's calibration, iris
 * model and smoothing), so the app passes it in.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Settings,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  Gaze,
  GazePointer,
  type GazePoint,
  GazePressable,
} from 'react-native-gaze';
import {
  FEEL_TARGETS,
  TARGET_MS,
  scoreTarget,
  summarize,
  type FeelSample,
  type FeelSummary,
  type FeelTarget,
  type Pose,
  poseOf,
} from './feel';
import { brandGradient, themedStyles, useColors } from './theme';
import { Button, Callout, Card, Page, Readout, useUi } from './ui';

const RUNS_KEY = 'rngaze.example.feelRuns';
const RUNS_KEPT = 10;

/** What the app was running, saved with each run to compare builds. */
export type FeelConfig = {
  libraryVersion: string;
  irisModel: boolean;
  fullReach: boolean;
  /** The screen correction's stretch per axis. */
  scaleX: number;
  scaleY: number;
  /** Head pose during the last calibration (null: none this launch). */
  calibrationPose: Pose | null;
  /** When it ran (ms since 1970). */
  calibratedAt: number | null;
};

type FeelRun = {
  kind: 'feel';
  createdAt: string;
  label: string;
  rating: number | null;
  config: FeelConfig;
  /** Share of the run's points from the iris model (the rest: ARKit's). */
  irisShare: number;
  summary: FeelSummary;
  targets: FeelTarget[];
};

type Phase =
  | { kind: 'intro' }
  | { kind: 'run'; index: number }
  | { kind: 'rate'; targets: FeelTarget[] }
  | { kind: 'done'; run: FeelRun }
  | { kind: 'error'; message: string };

const nowMs = (): number =>
  (globalThis as { performance?: { now(): number } }).performance?.now() ??
  Date.now();

function loadRuns(): FeelRun[] {
  try {
    const saved = Settings.get(RUNS_KEY);
    return typeof saved === 'string' ? (JSON.parse(saved) as FeelRun[]) : [];
  } catch {
    return [];
  }
}

function saveRun(run: FeelRun) {
  // The per-target detail is shared and logged, not kept on the device.
  const kept = [{ ...run, targets: [] }, ...loadRuns()].slice(0, RUNS_KEPT);
  try {
    Settings.set({ [RUNS_KEY]: JSON.stringify(kept) });
  } catch {
    // Settings is iOS-only.
  }
}

const fmt = (v: number, digits = 2) =>
  Number.isFinite(v) ? v.toFixed(digits) : '—';
const pct = (v: number) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(0)}%` : '—';

function sinceCalibration(run: FeelRun): string {
  const at = run.config.calibratedAt;
  if (at === null) return '';
  const min = (Date.parse(run.createdAt) - at) / 60000;
  return min < 1 ? 'under a minute after it' : `${min.toFixed(0)} min after it`;
}

function configLabel(c: FeelConfig, irisShare: number | null): string {
  const model = !c.irisModel
    ? 'ARKit'
    : irisShare === null || irisShare >= 0.995
      ? 'iris'
      : `iris on ${pct(irisShare)} of points`;
  return [
    model,
    c.fullReach ? 'full reach' : 'balanced',
    `×${fmt(c.scaleX)} / ×${fmt(c.scaleY)}`,
  ].join(' · ');
}

export function FeelTest({
  point,
  faceDetected,
  config,
  onClose,
}: {
  point: GazePoint | null;
  faceDetected: boolean;
  config: FeelConfig;
  onClose: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>({ kind: 'intro' });
  const [runs, setRuns] = useState<FeelRun[]>(loadRuns);
  // Points per target, timed from the target appearing.
  const samples = useRef<FeelSample[][]>([]);
  // The target being shown (-1: none) and when it appeared. Set together
  // when a target appears, so no point from before it is counted.
  const shown = useRef(-1);
  const onset = useRef(0);
  const frames = useRef({ iris: 0, total: 0 });
  // Read when the run ends, without restarting the timer.
  const calibrationPose = useRef(config.calibrationPose);
  calibrationPose.current = config.calibrationPose;
  const running = phase.kind === 'run' ? phase.index : -1;

  const show = (index: number) => {
    shown.current = index;
    onset.current = nowMs();
    setPhase(index < 0 ? { kind: 'intro' } : { kind: 'run', index });
  };

  // Every new point that reaches the screen while a target is shown (the
  // hook only produces points with a face in view).
  useEffect(() => {
    const i = shown.current;
    if (i < 0 || !point) return;
    samples.current[i]?.push({
      t: nowMs() - onset.current,
      x: point.normalizedX,
      y: point.normalizedY,
      pose: poseOf(point.sample),
    });
    frames.current.total += 1;
    if (point.sample.estimator === 'iris') frames.current.iris += 1;
  }, [point]);

  // Steps through the targets.
  useEffect(() => {
    if (running < 0) return;
    const timer = setTimeout(() => {
      if (running + 1 < FEEL_TARGETS.length) {
        show(running + 1);
        return;
      }
      shown.current = -1;
      const device = Gaze.getDeviceInfo();
      if (!device) {
        setPhase({ kind: 'error', message: 'Native module not linked.' });
        return;
      }
      setPhase({
        kind: 'rate',
        targets: FEEL_TARGETS.map((t, i) =>
          scoreTarget(
            t,
            samples.current[i] ?? [],
            device,
            calibrationPose.current
          )
        ),
      });
    }, TARGET_MS);
    return () => clearTimeout(timer);
  }, [running]);

  const start = () => {
    samples.current = FEEL_TARGETS.map(() => []);
    frames.current = { iris: 0, total: 0 };
    show(0);
  };

  const finish = (targets: FeelTarget[], rating: number | null) => {
    const { iris, total } = frames.current;
    const irisShare = total > 0 ? iris / total : Number.NaN;
    const run: FeelRun = {
      kind: 'feel',
      createdAt: new Date().toISOString(),
      label: configLabel(config, irisShare),
      rating,
      config,
      irisShare,
      summary: summarize(targets),
      targets,
    };
    console.log(`BENCHMARK_RESULT ${JSON.stringify(run)}`);
    saveRun(run);
    setRuns(loadRuns());
    setPhase({ kind: 'done', run });
  };

  if (phase.kind === 'run') {
    const target = FEEL_TARGETS[phase.index]!;
    const size = 28;
    return (
      <View style={styles.screen}>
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
        <Text style={styles.progress}>
          {phase.index + 1} / {FEEL_TARGETS.length}
          {faceDetected ? '' : ' · no face'}
        </Text>
        <GazePressable style={styles.cancel} onPress={() => show(-1)}>
          <Text style={styles.cancelText}>Cancel</Text>
        </GazePressable>
        <GazePointer
          point={point}
          visible={faceDetected}
          color={colors.pointer}
        />
      </View>
    );
  }

  if (phase.kind === 'rate') {
    return (
      <Page
        title="How did it feel?"
        onClose={() => finish(phase.targets, null)}
      >
        <Text style={ui.body}>
          1: unusable, 3: usable with effort, 5: it goes where I look.
        </Text>
        <View style={styles.ratings}>
          {[1, 2, 3, 4, 5].map((r) => (
            <Button
              key={r}
              label={String(r)}
              variant="alt"
              style={styles.rating}
              onPress={() => finish(phase.targets, r)}
            />
          ))}
        </View>
        <Button
          label="Skip"
          variant="alt"
          onPress={() => finish(phase.targets, null)}
        />
      </Page>
    );
  }

  const history = (
    <Card icon="🗂" title="Recent runs">
      {runs.length === 0 ? (
        <Text style={ui.note}>None yet.</Text>
      ) : (
        runs.map((r) => (
          <View key={r.createdAt} style={styles.historyRow}>
            <Text style={ui.mono}>
              {r.createdAt.slice(5, 16).replace('T', ' ')} ·{' '}
              {fmt(r.summary.meanErrorCm)} cm · jitter{' '}
              {fmt(r.summary.meanJitterCm)} · {fmt(r.summary.jumpsPerMin, 1)}{' '}
              jumps/min · {fmt(r.summary.medianSettleMs, 0)} ms · bottom{' '}
              {fmt(r.summary.errorBottomCm)} cm · drift{' '}
              {fmt(r.summary.driftDeg, 1)}° · reach {pct(r.summary.reachX)}/
              {pct(r.summary.reachY)} · rated {r.rating ?? '—'}
            </Text>
            <Text style={ui.note}>{r.label}</Text>
          </View>
        ))
      )}
    </Card>
  );

  if (phase.kind === 'done') {
    const { run } = phase;
    const s = run.summary;
    return (
      <Page title="Feel test" onClose={onClose}>
        <Card icon="🎯" title={`${s.targets} targets`}>
          <Readout
            rows={[
              [
                'error',
                `${fmt(s.meanErrorCm)} cm (median ${fmt(s.medianErrorCm)})`,
              ],
              ['jitter', `${fmt(s.meanJitterCm)} cm`],
              ['jumps', `${fmt(s.jumpsPerMin, 1)} per min`],
              ['settle', `${fmt(s.medianSettleMs, 0)} ms`],
              [
                'by row',
                `top ${fmt(s.errorTopCm)} · middle ${fmt(s.errorMiddleCm)} · bottom ${fmt(s.errorBottomCm)} cm`,
              ],
              ['reach', `${pct(s.reachX)} across, ${pct(s.reachY)} down`],
              [
                'drift',
                run.config.calibrationPose
                  ? `${fmt(s.driftDeg, 1)}° · ${fmt(s.driftCm, 1)} cm from the calibration pose, ${sinceCalibration(run)}`
                  : 'no calibration this launch',
              ],
              ['rating', run.rating ? `${run.rating} / 5` : '—'],
            ]}
          />
          <Text style={ui.note}>{run.label}</Text>
          <View style={styles.buttonRow}>
            <Button label="Run again" onPress={start} />
            <Button
              label="Share"
              variant="alt"
              onPress={() =>
                Share.share({
                  title: `gaze-feel-${run.createdAt}.json`,
                  message: JSON.stringify(run),
                })
              }
            />
          </View>
        </Card>
        {history}
      </Page>
    );
  }

  return (
    <Page title="Feel test" onClose={onClose}>
      <Text style={ui.body}>
        {FEEL_TARGETS.length} targets, {TARGET_MS / 1000} s each (about{' '}
        {Math.round((FEEL_TARGETS.length * TARGET_MS) / 1000)} s). Look at each
        target as it appears and keep looking until the next one. The teal dot
        stays on, so the score is what you see: your calibration, the iris model
        and the smoothing as they are set now.
      </Text>
      <Text style={ui.note}>
        Scores the error, the shake while you hold still, jumps of more than 1
        cm, how long the dot takes to settle on a new target, and how far it
        reaches toward the edges. Then you rate it 1–5.
      </Text>
      <Text style={ui.note}>Now: {configLabel(config, null)}</Text>
      {phase.kind === 'error' ? (
        <Callout kind="danger">{phase.message}</Callout>
      ) : null}
      <Button label="Start" onPress={start} />
      {history}
    </Page>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bgAlt },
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
    progress: {
      position: 'absolute',
      bottom: 20,
      alignSelf: 'center',
      color: colors.text3,
      fontSize: 13,
    },
    cancel: { position: 'absolute', bottom: 12, right: 16, padding: 8 },
    cancelText: { color: colors.brand1, fontSize: 15, fontWeight: '500' },
    ratings: { flexDirection: 'row', gap: 8 },
    rating: { flex: 1 },
    buttonRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    historyRow: { gap: 2, paddingVertical: 4 },
  })
);
