import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Linking,
  Platform,
  Settings,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Gaze,
  GazePointer,
  GazeTargetProvider,
  ScreenCorrection,
  useGaze,
  type CameraPermissionStatus,
  type GazeTapSample,
} from 'react-native-gaze';
import { Benchmark } from './Benchmark';
import type { Pose } from './feel';
import { FeelTest } from './FeelTest';
import { GazeButtons } from './GazeButtons';
import { HowItWorks } from './HowItWorks';
import { QuickCalibration, RECENTER_DOTS } from './QuickCalibration';
import { Shell, type DrawerGroup } from './Shell';
import {
  DOCS_URL,
  REPO_URL,
  ThemeProvider,
  palettes,
  themedStyles,
  useColors,
} from './theme';
import {
  Badge,
  Button,
  Callout,
  Card,
  Logo,
  Page,
  Readout,
  SwitchRow,
  useUi,
} from './ui';

// The library's root package.json (this example lives in its repo).
const libraryVersion: string = require('../../package.json').version;

// Saved on the device (iOS NSUserDefaults) between launches. The stretch and
// shift; the key predates the ScreenCorrection name (same format).
const CORRECTION_KEY = 'rngaze.example.implicitCalibration';
// The two flags below got new defaults (iris and full reach on); new keys so
// existing installs start from them once.
const IRIS_KEY = 'rngaze.example.irisModel.v2';
const REACH_KEY = 'rngaze.example.fullReach.v2';
const LIGHT_KEY = 'rngaze.example.lightMode';
// Every button is a GazeTarget (the library's GazePressable): the gaze
// highlights the one it is on. Press by looking (dwell) everywhere, off by
// default: a menu you are reading would press itself.
const LOOK_TO_PRESS_KEY = 'rngaze.example.lookToPress';
// Each tap on a button is a calibration dot: the gaze just before the tap
// was almost certainly on it. On recorded sessions ~10 taps match the 5-dot
// calibration (benchmarks/analysis/magnet_sim.py).
const LEARN_TAPS_KEY = 'rngaze.example.learnFromTaps';
// The 5-dot calibration's adjustment to the iris model's weights. Versioned
// with the model's weights: an adjustment only fits the weights it was made on.
// v2: the fine-tuned eye network; a v1 adjustment belongs to the old weights.
// v5: the network retrained on 58 sessions (ft-v6) and the weights refitted.
const IRIS_ADJUSTMENT_KEY = 'rngaze.example.irisAdjustment.v5';
// What the "Full horizontal reach" flag sets: halfway between the balanced
// and the full stretch. Full overshot (up to ~112% of the way to the edges).
const REACH_ON = 0.5;

type Section = 'home' | 'calibration' | 'learn' | 'about';

/** A saved boolean flag, or `fallback` when none is saved. */
function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const saved = Settings.get(key);
    return typeof saved === 'boolean' ? saved : fallback;
  } catch {
    return fallback;
  }
}

// On by default: the dot reaches the left and right edges.
function loadFullReach(): boolean {
  return loadFlag(REACH_KEY, true);
}

function loadCorrection(): ScreenCorrection {
  try {
    const saved = Settings.get(CORRECTION_KEY);
    if (typeof saved === 'string') {
      return ScreenCorrection.fromJSON(JSON.parse(saved));
    }
  } catch {
    // No saved calibration, or an unreadable one: start fresh.
  }
  return new ScreenCorrection();
}

function saveCorrection(c: ScreenCorrection) {
  try {
    Settings.set({ [CORRECTION_KEY]: JSON.stringify(c.toJSON()) });
  } catch {
    // Settings is iOS-only; elsewhere the calibration lasts until restart.
  }
}

// On by default (iOS). Without the model file on the phone the built-in
// model runs anyway.
function loadIrisOn(): boolean {
  return loadFlag(IRIS_KEY, true);
}

function loadIrisAdjustment(): number[] | null {
  try {
    const saved = Settings.get(IRIS_ADJUSTMENT_KEY);
    if (typeof saved !== 'string' || saved === '') return null;
    const parsed: unknown = JSON.parse(saved);
    return Array.isArray(parsed) && parsed.every((v) => typeof v === 'number')
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** Applies and saves the iris model's adjustment; null removes it. */
function setIrisAdjustment(adjustment: ReadonlyArray<number> | null) {
  Gaze.irisCalibration.set(adjustment ?? []);
  try {
    Settings.set({
      [IRIS_ADJUSTMENT_KEY]: adjustment ? JSON.stringify(adjustment) : '',
    });
  } catch {}
}

function loadLight(): boolean {
  try {
    return Settings.get(LIGHT_KEY) === true;
  } catch {
    return false;
  }
}

export default function App() {
  const [light, setLightState] = useState(loadLight);
  const setLight = (on: boolean) => {
    setLightState(on);
    try {
      Settings.set({ [LIGHT_KEY]: on });
    } catch {}
  };
  return (
    <ThemeProvider value={light ? palettes.light : palettes.dark}>
      <Main light={light} onLightChange={setLight} />
    </ThemeProvider>
  );
}

function Main({
  light,
  onLightChange,
}: {
  light: boolean;
  onLightChange: (on: boolean) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
  const supported = Gaze.isSupported();
  const [permission, setPermission] = useState<CameraPermissionStatus>(() =>
    Gaze.getCameraPermissionStatus()
  );
  // The 5-dot calibration runs at launch; it and the 2-dot re-centre also run
  // from their buttons.
  const [quickCalibrating, setQuickCalibrating] = useState(false);
  const [recentering, setRecentering] = useState(false);
  const [autoCalibrated, setAutoCalibrated] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [feelTesting, setFeelTesting] = useState(false);
  const [buttons, setButtons] = useState(false);
  // The section shown in the app's frame (the drawer switches it).
  const [section, setSection] = useState<Section>('home');
  // A per-axis shift and stretch of the model's estimate, fitted by the 5-dot
  // calibration and moved by the re-centre.
  const [correction] = useState(() => {
    const c = loadCorrection();
    c.horizontalReach = loadFullReach() ? REACH_ON : 'balanced';
    return c;
  });
  // Feature flag: fit the horizontal stretch for full reach to the edges.
  const [fullReach, setFullReachState] = useState(loadFullReach);
  const setFullReach = (on: boolean) => {
    setFullReachState(on);
    correction.horizontalReach = on ? REACH_ON : 'balanced';
    try {
      Settings.set({ [REACH_KEY]: on });
    } catch {}
  };
  // The head pose of the last 5-dot calibration or re-centre, and when.
  const [calibratedPose, setCalibratedPose] = useState<{
    pose: Pose;
    at: number;
  } | null>(null);
  // Calibration dots in the correction (0: uncalibrated).
  const [correctionCount, setCorrectionCount] = useState(
    () => correction.count
  );
  // Research: the experimental iris model (iOS, needs the Core ML model in
  // the app's Documents folder). Its estimate differs from the built-in
  // model's, so switching recalibrates.
  const [irisOn, setIrisOnState] = useState(() => {
    const on = loadIrisOn();
    // The last 5-dot calibration's adjustment, until the next one.
    if (on) Gaze.irisCalibration.set(loadIrisAdjustment() ?? []);
    return on;
  });
  const setIrisOn = (on: boolean) => {
    setIrisOnState(on);
    try {
      Settings.set({ [IRIS_KEY]: on });
    } catch {}
    setIrisAdjustment(null);
    correction.reset();
    saveCorrection(correction);
    setCorrectionCount(0);
    setQuickCalibrating(true);
  };
  const [lookToPress, setLookToPressState] = useState(() =>
    loadFlag(LOOK_TO_PRESS_KEY, false)
  );
  const setLookToPress = (on: boolean) => {
    setLookToPressState(on);
    try {
      Settings.set({ [LOOK_TO_PRESS_KEY]: on });
    } catch {}
  };
  const [learnTaps, setLearnTapsState] = useState(() =>
    loadFlag(LEARN_TAPS_KEY, true)
  );
  const setLearnTaps = (on: boolean) => {
    setLearnTapsState(on);
    try {
      Settings.set({ [LEARN_TAPS_KEY]: on });
    } catch {}
  };
  const onTapSample = useCallback(
    (s: GazeTapSample) => {
      if (!learnTaps) return;
      correction.add(s.estimate, s.target, s.axes);
      saveCorrection(correction);
      setCorrectionCount(correction.count);
    },
    [learnTaps, correction]
  );
  useEffect(() => {
    if (supported && permission === 'granted' && !autoCalibrated) {
      setAutoCalibrated(true);
      // The full 5-dot calibration every launch: on recorded sessions it
      // beats re-centring a saved calibration (1.26 cm against 1.66 with the
      // iris model), which no longer fits once the posture changes.
      setQuickCalibrating(true);
    }
  }, [supported, permission, autoCalibrated]);

  const tracking =
    supported &&
    permission === 'granted' &&
    !quickCalibrating &&
    !recentering &&
    !benchmarking &&
    !collecting &&
    // Nothing on How it works uses the gaze, so the camera is off there.
    section !== 'learn';
  const { point, faceDetected, status, error } = useGaze({
    enabled: tracking,
    // The 5-dot calibration and re-centre always apply.
    screenCorrection: correction,
    irisModel: irisOn,
  });

  // Every screen's buttons are gaze targets.
  const targets = (node: ReactNode) => (
    <GazeTargetProvider
      point={tracking && faceDetected ? point : null}
      dwell={lookToPress}
      onTapSample={onTapSample}
      highlightColor={
        light ? 'rgba(0, 0, 0, 0.07)' : 'rgba(255, 255, 255, 0.1)'
      }
      progressColor={colors.pointer}
    >
      {node}
    </GazeTargetProvider>
  );

  if (!supported) {
    return targets(
      <Centered>
        <Logo size={72} />
        <Text style={styles.heroName}>react-native-gaze</Text>
        <Callout kind="warning">
          Gaze tracking is not supported on this device. iOS needs a TrueDepth
          (Face ID) camera; Android needs a front camera.
        </Callout>
      </Centered>
    );
  }

  if (permission !== 'granted') {
    return targets(
      <Centered>
        <Logo size={72} />
        <Text style={styles.heroName}>react-native-gaze</Text>
        <Text style={[ui.body, styles.center]}>
          Gaze is computed on this device from the front camera. Every frame is
          thrown away; no images leave the phone.
        </Text>
        <Button
          label={
            permission === 'denied'
              ? 'Camera access denied (open Settings)'
              : 'Allow camera'
          }
          style={styles.centerSelf}
          onPress={async () =>
            setPermission(await Gaze.requestCameraPermission())
          }
        />
      </Centered>
    );
  }

  if (quickCalibrating) {
    return targets(
      <QuickCalibration
        skipLabel={correction.count > 0 ? 'Use saved' : 'Skip'}
        irisModel={irisOn}
        adaptIris
        onSkip={() => setQuickCalibrating(false)}
        onComplete={(pairs, irisAdjustment, pose) => {
          // Already applied by the solve: the pairs are its estimates.
          if (irisAdjustment) setIrisAdjustment(irisAdjustment);
          if (pairs.length >= 3) {
            // A fresh start: the posture may have changed since last time.
            correction.reset();
            for (const p of pairs) correction.add(p.estimate, p.target);
            saveCorrection(correction);
            setCorrectionCount(correction.count);
            setCalibratedPose(pose ? { pose, at: Date.now() } : null);
          }
          setQuickCalibrating(false);
        }}
      />
    );
  }

  if (recentering) {
    return targets(
      <QuickCalibration
        dots={RECENTER_DOTS}
        skipLabel="Skip"
        irisModel={irisOn}
        alt={{
          label: 'Full 5-dot',
          onPress: () => {
            setRecentering(false);
            setQuickCalibrating(true);
          },
        }}
        onSkip={() => setRecentering(false)}
        onComplete={(pairs, _adjustment, pose) => {
          if (pairs.length > 0) {
            correction.recenter(pairs);
            saveCorrection(correction);
            setCorrectionCount(correction.count);
            setCalibratedPose(pose ? { pose, at: Date.now() } : null);
          }
          setRecentering(false);
        }}
      />
    );
  }

  if (benchmarking) {
    return targets(
      <Benchmark irisModel={irisOn} onClose={() => setBenchmarking(false)} />
    );
  }

  if (collecting) {
    return targets(
      <Benchmark
        collect
        irisModel={irisOn}
        onClose={() => setCollecting(false)}
      />
    );
  }

  if (feelTesting) {
    return targets(
      <FeelTest
        point={point}
        faceDetected={faceDetected}
        config={{
          libraryVersion,
          irisModel: irisOn,
          fullReach,
          scaleX: correction.correction.x.scale,
          scaleY: correction.correction.y.scale,
          calibrationPose: calibratedPose?.pose ?? null,
          calibratedAt: calibratedPose?.at ?? null,
        }}
        onClose={() => setFeelTesting(false)}
      />
    );
  }

  if (buttons) {
    return targets(
      <GazeButtons
        point={point}
        faceDetected={faceDetected}
        onClose={() => setButtons(false)}
      />
    );
  }

  const mode = correctionCount === 0 ? 'uncalibrated' : 'calibrated';
  const tone = !faceDetected
    ? 'yellow'
    : status === 'running'
      ? 'green'
      : 'muted';

  const groups: DrawerGroup[] = [
    {
      items: [
        {
          key: 'home',
          label: 'Live gaze',
          icon: '👁',
          hint: 'The dot and live values',
        },
        { key: 'calibration', label: 'Calibration', icon: '🧭', hint: mode },
      ],
    },
    {
      title: 'Explore',
      items: [
        {
          key: 'buttons',
          label: 'Gaze buttons',
          icon: '🎯',
          hint: 'Press by looking',
          opensScreen: true,
        },
        {
          key: 'learn',
          label: 'How it works',
          icon: '🔬',
          hint: 'Camera to dot, in detail',
        },
      ],
    },
    {
      title: 'Research',
      items: [
        {
          key: 'benchmark',
          label: 'Benchmark',
          icon: '📊',
          hint: 'Accuracy and performance tests',
          opensScreen: true,
        },
        {
          key: 'collect',
          label: 'Collect',
          icon: '🎥',
          hint: 'Record dots for the eye network',
          opensScreen: true,
        },
        {
          key: 'feel',
          label: 'Feel test',
          icon: '🎯',
          hint: 'Score the dot as you see it',
          opensScreen: true,
        },
      ],
    },
    {
      title: 'App',
      items: [
        {
          key: 'flags',
          label: 'Feature flags',
          icon: '⚑',
          hint: 'Light mode, iris model, reach…',
          opensFlags: true,
        },
        {
          key: 'about',
          label: 'About',
          icon: 'ℹ️',
          hint: 'Version and links',
        },
      ],
    },
  ];

  const select = (key: string) => {
    if (key === 'buttons') setButtons(true);
    else if (key === 'benchmark') setBenchmarking(true);
    else if (key === 'collect') setCollecting(true);
    else if (key === 'feel') setFeelTesting(true);
    else setSection(key as Section);
  };

  const links = (
    <View style={styles.buttonRow}>
      <Button
        label="Docs"
        variant="alt"
        onPress={() => Linking.openURL(DOCS_URL)}
      />
      <Button
        label="GitHub"
        variant="alt"
        onPress={() => Linking.openURL(REPO_URL)}
      />
    </View>
  );

  let content: React.ReactNode;
  if (section === 'learn') {
    content = <HowItWorks />;
  } else if (section === 'calibration') {
    content = (
      <Page>
        <Text style={ui.body}>
          The built-in model is fitted to other people. Calibration measures how
          it is off for you, in the way you are holding the phone now.
          Currently: {mode}.
        </Text>

        <Card icon="⏱" title="5-dot calibration">
          <Text style={ui.note}>
            Five dots, about 9 seconds. Runs at every launch; redo it when you
            change position (sitting, standing, lying down). With the iris model
            it also adjusts the model to you and this session.
          </Text>
          <Button
            label="Start 5-dot"
            onPress={() => setQuickCalibrating(true)}
          />
          <Text style={ui.note}>
            Re-centre: two dots, about 3.5 seconds. Quicker but less accurate
            than the 5-dot calibration: it keeps the stretch learned so far and
            only lines the estimate up again.
          </Text>
          <Button
            label="Re-centre"
            variant="alt"
            // Nothing learned yet to keep: the full calibration instead.
            onPress={() =>
              correction.count > 0
                ? setRecentering(true)
                : setQuickCalibrating(true)
            }
          />
        </Card>
      </Page>
    );
  } else if (section === 'about') {
    content = (
      <Page>
        <Card icon="ℹ️" title="About">
          <View style={styles.badges}>
            <Badge label={`v${libraryVersion}`} />
            <Badge
              label={Platform.OS === 'ios' ? 'ARKit' : 'MediaPipe'}
              tone="muted"
            />
          </View>
          <Text style={ui.note}>
            On-device eye gaze tracking for React Native. Released under the MIT
            License. Every camera frame stays on this device.
          </Text>
          {links}
        </Card>
      </Page>
    );
  } else {
    content = (
      <Page>
        <View style={styles.hero}>
          <Text style={styles.heroText}>
            Eye gaze tracking for React Native.
          </Text>
          <Text style={styles.tagline}>
            The teal dot follows your eyes. It calibrates with five dots at
            launch; recalibrate when you change position.
          </Text>
        </View>

        <Card>
          <View style={styles.badges}>
            <Badge
              label={faceDetected ? 'Face in view' : 'No face'}
              tone={tone}
            />
            <Badge
              label={mode}
              tone={correctionCount > 0 ? 'brand' : 'muted'}
            />
            {Platform.OS === 'ios' ? (
              <Badge
                label={
                  point?.sample.estimator === 'iris'
                    ? 'iris model'
                    : 'ARKit model'
                }
                tone="muted"
              />
            ) : null}
          </View>
          <Readout
            rows={[
              ['status', status],
              [
                'gaze',
                point
                  ? `x ${point.x.toFixed(0).padStart(4)}  y ${point.y
                      .toFixed(0)
                      .padStart(4)}`
                  : '—',
              ],
              [
                'blink L/R',
                point
                  ? `${point.sample.leftEyeBlink.toFixed(2)} / ${point.sample.rightEyeBlink.toFixed(2)}`
                  : '—',
              ],
              [
                'distance',
                point?.sample.faceDistance
                  ? `${(point.sample.faceDistance * 100).toFixed(0)} cm`
                  : '—',
              ],
            ]}
          />
          {error ? (
            <Callout kind="danger">
              {error.code}: {error.message}
            </Callout>
          ) : null}
        </Card>

        <View style={styles.buttonRow}>
          <Button
            label="Recalibrate"
            onPress={() => setQuickCalibrating(true)}
          />
          <Button
            label="Gaze buttons"
            variant="alt"
            onPress={() => setButtons(true)}
          />
        </View>
        <Text style={ui.note}>
          More in the menu (top left): calibration options, how it works, the
          benchmark and settings.
        </Text>
      </Page>
    );
  }

  return targets(
    <View style={styles.container}>
      <Shell
        groups={groups}
        active={section}
        onSelect={select}
        right={<Badge label={faceDetected ? 'Face' : 'No face'} tone={tone} />}
        flags={
          <>
            <FlagGroup title="Display">
              <SwitchRow
                label="Light mode"
                value={light}
                onValueChange={onLightChange}
              />
              <Text style={ui.note}>
                A mostly white screen lights your face, which helps the camera
                in a dim room. Calibration dots appear on white.
              </Text>
            </FlagGroup>

            <FlagGroup title="Gaze targets">
              <SwitchRow
                label="Look to press"
                value={lookToPress}
                onValueChange={setLookToPress}
              />
              <Text style={ui.note}>
                {lookToPress
                  ? 'On: looking at any button for 0.8 s presses it.'
                  : 'Off: the button you look at is highlighted; tap to press. The Gaze buttons screen always presses by looking.'}
              </Text>
              <SwitchRow
                label="Learn from taps"
                value={learnTaps}
                onValueChange={setLearnTaps}
              />
              <Text style={ui.note}>
                {learnTaps
                  ? 'On: each tap on a button is a calibration dot (you were looking at it just before), so the dot keeps lining up as you use the app.'
                  : 'Off: only the calibration screens change the calibration.'}
              </Text>
            </FlagGroup>

            <FlagGroup title="Calibration">
              <SwitchRow
                label="Full horizontal reach"
                value={fullReach}
                onValueChange={setFullReach}
              />
              <Text style={ui.note}>
                {fullReach
                  ? `On: a stronger stretch, so the dot gets closer to the left and right edges (about 91% of the way, instead of 85%), for a little more error and shake. Stretch now ×${correction.correction.x.scale.toFixed(2)}.`
                  : `Off: the stretch with the least average error, which stops the dot about 15% short of the left and right edges. Stretch now ×${correction.correction.x.scale.toFixed(2)}.`}
              </Text>
            </FlagGroup>

            {Platform.OS === 'ios' ? (
              <FlagGroup title="Gaze model · experimental">
                <SwitchRow
                  label="Iris model"
                  value={irisOn}
                  onValueChange={setIrisOn}
                />
                <Text style={ui.note}>
                  {irisOn
                    ? point?.sample.estimator === 'iris'
                      ? 'On: the iris centre in each eye image is part of the model. Switching recalibrates.'
                      : 'On, but not running: copy iris_landmark.mlpackage into the app’s Documents folder.'
                    : 'Off: the built-in ARKit model. Switching recalibrates. On by default.'}
                </Text>
              </FlagGroup>
            ) : null}
          </>
        }
        footer={
          <>
            <Text style={ui.note}>
              v{libraryVersion} ·{' '}
              {Platform.OS === 'ios' ? 'ARKit' : 'MediaPipe'}
            </Text>
            {links}
          </>
        }
      >
        {content}
      </Shell>
      <GazePointer
        point={point}
        visible={faceDetected}
        color={colors.pointer}
      />
    </View>
  );
}

function FlagGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.flagGroup}>
      <Text style={styles.flagGroupTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.container, styles.centered]}>
      <StatusBar barStyle={colors.statusBar} />
      {children}
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    flagGroup: {
      backgroundColor: colors.bg,
      borderRadius: 12,
      padding: 14,
      gap: 8,
    },
    flagGroupTitle: {
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      color: colors.text3,
    },
    centered: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      gap: 16,
    },
    center: { textAlign: 'center' },
    centerSelf: { alignSelf: 'center' },
    content: {
      paddingTop: 72,
      paddingHorizontal: 20,
      paddingBottom: 48,
      gap: 16,
    },
    hero: { gap: 10, marginBottom: 12 },
    heroName: {
      fontSize: 34,
      fontWeight: '800',
      letterSpacing: -0.8,
      color: colors.brand1,
    },
    heroText: {
      fontSize: 26,
      fontWeight: '700',
      letterSpacing: -0.5,
      color: colors.text1,
    },
    tagline: { fontSize: 16, lineHeight: 24, color: colors.text2 },
    badges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    buttonRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
    footer: {
      marginTop: 16,
      paddingTop: 24,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
      alignItems: 'center',
      gap: 14,
    },
  })
);
