import { useEffect, useState } from 'react';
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
  GazeCalibrationView,
  GazePointer,
  ImplicitCalibration,
  useGaze,
  type CameraPermissionStatus,
  type GazeCalibration,
} from 'react-native-gaze';
import { Benchmark } from './Benchmark';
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

// Saved on the device (iOS NSUserDefaults) between launches.
const IMPLICIT_KEY = 'rngaze.example.implicitCalibration';
// The three flags below got new defaults (taps off, iris and full reach on);
// new keys so existing installs start from them once.
const IMPLICIT_ON_KEY = 'rngaze.example.learnFromTaps';
const IRIS_KEY = 'rngaze.example.irisModel.v2';
// Read by the native tracker on every frame (research).
const SMOOTH_HEAD_KEY = 'rngaze.research.smoothHeadPose';
const REACH_KEY = 'rngaze.example.fullReach.v2';
const LIGHT_KEY = 'rngaze.example.lightMode';
// The 5-dot calibration's adjustment to the iris model's weights. Versioned
// with the model's weights: an adjustment only fits the weights it was made on.
const IRIS_ADJUSTMENT_KEY = 'rngaze.example.irisAdjustment.v1';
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

function loadImplicit(): ImplicitCalibration {
  try {
    const saved = Settings.get(IMPLICIT_KEY);
    if (typeof saved === 'string') {
      return ImplicitCalibration.fromJSON(JSON.parse(saved));
    }
  } catch {
    // No saved calibration, or an unreadable one: start fresh.
  }
  return new ImplicitCalibration();
}

function saveImplicit(c: ImplicitCalibration) {
  try {
    Settings.set({ [IMPLICIT_KEY]: JSON.stringify(c.toJSON()) });
  } catch {
    // Settings is iOS-only; elsewhere the calibration lasts until restart.
  }
}

// Off by default: the 5-dot calibration and the re-centre still apply; taps
// only refine them when this is on.
function loadImplicitOn(): boolean {
  return loadFlag(IMPLICIT_ON_KEY, false);
}

// On by default (iOS). Without the model file on the phone the built-in
// model runs anyway.
function loadIrisOn(): boolean {
  return loadFlag(IRIS_KEY, true);
}

// On by default; written back at launch so the native side sees the default.
function loadSmoothHeadOn(): boolean {
  const on = loadFlag(SMOOTH_HEAD_KEY, true);
  try {
    Settings.set({ [SMOOTH_HEAD_KEY]: on });
  } catch {}
  return on;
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
  const [calibrating, setCalibrating] = useState(false);
  // At launch: a 2-dot re-centre when a calibration is saved, else the 5-dot
  // quick calibration. Both also run from their buttons.
  const [quickCalibrating, setQuickCalibrating] = useState(false);
  const [recentering, setRecentering] = useState(false);
  const [autoCalibrated, setAutoCalibrated] = useState(false);
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);
  const [buttons, setButtons] = useState(false);
  // The section shown in the app's frame (the drawer switches it).
  const [section, setSection] = useState<Section>('home');
  // A per-axis shift and stretch of the built-in model's estimate, seeded by
  // the 5-dot calibration and refined by every tap. Kept when switched off.
  const [implicit] = useState(() => {
    const c = loadImplicit();
    c.horizontalReach = loadFullReach() ? REACH_ON : 'balanced';
    return c;
  });
  // Feature flag: fit the horizontal stretch for full reach to the edges.
  const [fullReach, setFullReachState] = useState(loadFullReach);
  const setFullReach = (on: boolean) => {
    setFullReachState(on);
    implicit.horizontalReach = on ? REACH_ON : 'balanced';
    try {
      Settings.set({ [REACH_KEY]: on });
    } catch {}
  };
  const [implicitOn, setImplicitOnState] = useState(loadImplicitOn);
  const [implicitCount, setImplicitCount] = useState(() => implicit.count);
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
    implicit.reset();
    saveImplicit(implicit);
    setImplicitCount(0);
    setQuickCalibrating(true);
  };
  // Research: smooth the head pose before the model (iOS). Takes effect on
  // the next frame; no recalibration.
  const [smoothHeadOn, setSmoothHeadOnState] = useState(loadSmoothHeadOn);
  const setSmoothHeadOn = (on: boolean) => {
    setSmoothHeadOnState(on);
    try {
      Settings.set({ [SMOOTH_HEAD_KEY]: on });
    } catch {}
  };
  const setImplicitOn = (on: boolean) => {
    setImplicitOnState(on);
    try {
      Settings.set({ [IMPLICIT_ON_KEY]: on });
    } catch {}
  };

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
    !calibrating &&
    !quickCalibrating &&
    !recentering &&
    !benchmarking &&
    // Nothing on How it works uses the gaze, so the camera is off there.
    section !== 'learn';
  const { point, faceDetected, status, error, observeTouch } = useGaze({
    enabled: tracking,
    calibration,
    // The 5-dot calibration and re-centre always apply.
    implicitCalibration: implicit,
    irisModel: irisOn,
  });
  // With "Learn from taps" on, every tap in the app is an observation of
  // where the user is looking.
  const onTouch = (event: {
    nativeEvent: { pageX: number; pageY: number };
  }) => {
    if (implicitOn && observeTouch(event) === 'accepted') {
      setImplicitCount(implicit.count);
      saveImplicit(implicit);
    }
  };

  if (!supported) {
    return (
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
    return (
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
    return (
      <QuickCalibration
        skipLabel={implicit.count > 0 ? 'Use saved' : 'Skip'}
        irisModel={irisOn}
        adaptIris
        onSkip={() => setQuickCalibrating(false)}
        onComplete={(pairs, irisAdjustment) => {
          // Already applied by the solve: the pairs are its estimates.
          if (irisAdjustment) setIrisAdjustment(irisAdjustment);
          if (pairs.length >= 3) {
            // A fresh start: the posture may have changed since last time.
            implicit.reset();
            for (const p of pairs) implicit.add(p.estimate, p.target);
            saveImplicit(implicit);
            setImplicitCount(implicit.count);
          }
          setQuickCalibrating(false);
        }}
      />
    );
  }

  if (recentering) {
    return (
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
        onComplete={(pairs) => {
          if (pairs.length > 0) {
            implicit.recenter(pairs);
            saveImplicit(implicit);
            setImplicitCount(implicit.count);
          }
          setRecentering(false);
        }}
      />
    );
  }

  if (calibrating) {
    return (
      <GazeCalibrationView
        onComplete={(model) => {
          setCalibration(model);
          setCalibrating(false);
        }}
        onCancel={() => setCalibrating(false)}
      />
    );
  }

  if (benchmarking) {
    return (
      <Benchmark
        calibration={calibration}
        irisModel={irisOn}
        onClose={() => setBenchmarking(false)}
      />
    );
  }

  if (buttons) {
    return (
      <GazeButtons
        point={point}
        faceDetected={faceDetected}
        observeTouch={onTouch}
        implicitOn={implicitOn && !calibration}
        implicitCount={implicitCount}
        onClose={() => setButtons(false)}
      />
    );
  }

  const mode = calibration
    ? '9-dot calibration'
    : implicitCount === 0
      ? 'uncalibrated'
      : implicitOn
        ? `calibrated + taps · ${implicitCount}`
        : 'calibrated';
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
          hint: 'Accuracy tests and data',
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
    else setSection(key as Section);
  };

  const links = (
    <View style={styles.buttonRow}>
      <Button
        label="Docs"
        variant="alt"
        onTouch={onTouch}
        onPress={() => Linking.openURL(DOCS_URL)}
      />
      <Button
        label="GitHub"
        variant="alt"
        onTouch={onTouch}
        onPress={() => Linking.openURL(REPO_URL)}
      />
    </View>
  );

  let content: React.ReactNode;
  if (section === 'learn') {
    content = <HowItWorks onTouch={onTouch} />;
  } else if (section === 'calibration') {
    content = (
      <Page>
        <Text style={ui.body}>
          The built-in model is fitted to other people. Calibration measures how
          it is off for you, in the way you are holding the phone now.
          Currently: {mode}.
        </Text>

        <Card icon="👆" title="Learn from taps">
          <Text style={ui.note}>
            {implicitOn && calibration
              ? 'Paused: the 9-dot calibration is set and takes precedence.'
              : implicitOn
                ? `On: starts from the 5-dot calibration and learns from every tap anywhere in the app: look at what you tap. ${implicitCount} observations.`
                : 'Off (default): the 5-dot calibration and re-centre are used as they are; taps change nothing.'}{' '}
            Turn it on or off, and choose full horizontal reach, in ⚑ Feature
            flags.
          </Text>
          {implicitCount > 0 ? (
            <Button
              label="Reset taps"
              variant="danger"
              onTouch={onTouch}
              onPress={() => {
                implicit.reset();
                saveImplicit(implicit);
                setImplicitCount(0);
              }}
            />
          ) : null}
        </Card>

        <Card icon="⏱" title="5-dot calibration">
          <Text style={ui.note}>
            Five dots, about 9 seconds. Runs at every launch; redo it when you
            change position (sitting, standing, lying down). With the iris model
            it also adjusts the model to you and this session. It restarts the
            tap learning from the new dots.
          </Text>
          <Button
            label="Start 5-dot"
            onTouch={onTouch}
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
            onTouch={onTouch}
            // Nothing learned yet to keep: the full calibration instead.
            onPress={() =>
              implicit.count > 0
                ? setRecentering(true)
                : setQuickCalibrating(true)
            }
          />
        </Card>

        <Card icon="🧭" title="9-dot calibration">
          <Text style={ui.note}>
            The library’s full calibration (GazeCalibrationView): nine dots and
            a more flexible model. While it is set it replaces the tap learning.
          </Text>
          {calibration ? (
            <Readout
              rows={[
                [
                  'fit error',
                  `${(calibration.trainingError * 100).toFixed(1)}% of screen`,
                ],
              ]}
            />
          ) : null}
          <View style={styles.buttonRow}>
            <Button
              label={calibration ? 'Redo 9-dot' : 'Start 9-dot'}
              variant="alt"
              onTouch={onTouch}
              onPress={() => setCalibrating(true)}
            />
            {calibration ? (
              <Button
                label="Clear 9-dot"
                variant="danger"
                onTouch={onTouch}
                onPress={() => setCalibration(null)}
              />
            ) : null}
          </View>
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
            Know where your users are looking.
          </Text>
          <Text style={styles.tagline}>
            The teal dot follows your eyes. Every tap teaches it where you were
            looking, so tap things while looking at them.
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
              tone={calibration || implicitCount > 0 ? 'brand' : 'muted'}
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
            onTouch={onTouch}
            onPress={() => setQuickCalibrating(true)}
          />
          <Button
            label="Gaze buttons"
            variant="alt"
            onTouch={onTouch}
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

  return (
    <View style={styles.container}>
      <Shell
        groups={groups}
        active={section}
        onSelect={select}
        onTouch={onTouch}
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

            <FlagGroup title="Calibration">
              <SwitchRow
                label="Learn from taps"
                value={implicitOn}
                onValueChange={setImplicitOn}
              />
              <Text style={ui.note}>
                {implicitOn && calibration
                  ? 'Paused while the 9-dot calibration is set.'
                  : implicitOn
                    ? `On: taps refine the 5-dot calibration. ${implicitCount} observations.`
                    : 'Off (default): taps change nothing; the 5-dot calibration and re-centre still apply.'}
              </Text>
              <SwitchRow
                label="Full horizontal reach"
                value={fullReach}
                onValueChange={setFullReach}
              />
              <Text style={ui.note}>
                {fullReach
                  ? `On: a stronger stretch, so the dot gets closer to the left and right edges (about 91% of the way, instead of 85%), for a little more error and shake. Stretch now ×${implicit.correction.x.scale.toFixed(2)}.`
                  : `Off: the stretch with the least average error, which stops the dot about 15% short of the left and right edges. Stretch now ×${implicit.correction.x.scale.toFixed(2)}.`}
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
                      ? 'On: the iris centre in each eye image is part of the model. Switching recalibrates. The 9-dot calibration uses the built-in model.'
                      : 'On, but not running: copy iris_landmark.mlpackage into the app’s Documents folder.'
                    : 'Off: the built-in ARKit model. Switching recalibrates. On by default.'}
                </Text>
                <SwitchRow
                  label="Smooth head pose"
                  value={smoothHeadOn}
                  onValueChange={setSmoothHeadOn}
                />
                <Text style={ui.note}>
                  {smoothHeadOn
                    ? 'On: the face’s pose is smoothed before the model, steadying the dot while the phone or head moves a little. Applies at once.'
                    : 'Off: the raw pose from ARKit. Applies at once.'}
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
