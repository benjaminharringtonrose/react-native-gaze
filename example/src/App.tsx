import { useEffect, useState } from 'react';
import {
  Linking,
  Platform,
  ScrollView,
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
import { QuickCalibration } from './QuickCalibration';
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
  Readout,
  SwitchRow,
  useUi,
} from './ui';

// The library's root package.json (this example lives in its repo).
const libraryVersion: string = require('../../package.json').version;

// Saved on the device (iOS NSUserDefaults) between launches.
const IMPLICIT_KEY = 'rngaze.example.implicitCalibration';
const IMPLICIT_ON_KEY = 'rngaze.example.implicitOn';
const IRIS_KEY = 'rngaze.example.irisModel';
const LIGHT_KEY = 'rngaze.example.lightMode';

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

function loadImplicitOn(): boolean {
  try {
    const saved = Settings.get(IMPLICIT_ON_KEY);
    return typeof saved === 'boolean' ? saved : true;
  } catch {
    return true;
  }
}

function loadIrisOn(): boolean {
  try {
    return Settings.get(IRIS_KEY) === true;
  } catch {
    return false;
  }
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
  // The 5-dot quick calibration runs once at launch (and from its button).
  const [quickCalibrating, setQuickCalibrating] = useState(false);
  const [autoCalibrated, setAutoCalibrated] = useState(false);
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);
  const [buttons, setButtons] = useState(false);
  const [explaining, setExplaining] = useState(false);
  // A per-axis shift and stretch of the built-in model's estimate, seeded by
  // the quick calibration and refined by every tap. Kept when switched off.
  const [implicit] = useState(loadImplicit);
  const [implicitOn, setImplicitOnState] = useState(loadImplicitOn);
  const [implicitCount, setImplicitCount] = useState(() => implicit.count);
  // Research: the experimental iris model (iOS, needs the Core ML model in
  // the app's Documents folder). Its estimate differs from the built-in
  // model's, so switching recalibrates.
  const [irisOn, setIrisOnState] = useState(loadIrisOn);
  const setIrisOn = (on: boolean) => {
    setIrisOnState(on);
    try {
      Settings.set({ [IRIS_KEY]: on });
    } catch {}
    implicit.reset();
    saveImplicit(implicit);
    setImplicitCount(0);
    setQuickCalibrating(true);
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
      setQuickCalibrating(true);
    }
  }, [supported, permission, autoCalibrated]);

  const tracking =
    supported &&
    permission === 'granted' &&
    !calibrating &&
    !quickCalibrating &&
    !benchmarking;
  const { point, faceDetected, status, error, observeTouch } = useGaze({
    enabled: tracking,
    calibration,
    implicitCalibration: implicitOn ? implicit : null,
    irisModel: irisOn,
  });
  // Every tap in the app is an observation of where the user is looking.
  const onTouch = (event: {
    nativeEvent: { pageX: number; pageY: number };
  }) => {
    if (observeTouch(event) === 'accepted') {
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
        onSkip={() => setQuickCalibrating(false)}
        onComplete={(pairs) => {
          if (pairs.length >= 3) {
            // A fresh start: the posture may have changed since last time.
            implicit.reset();
            for (const p of pairs) implicit.add(p.estimate, p.target);
            saveImplicit(implicit);
            setImplicitCount(implicit.count);
            setImplicitOn(true);
          }
          setQuickCalibrating(false);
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

  if (explaining) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle={colors.statusBar} />
        <HowItWorks
          point={point}
          faceDetected={faceDetected}
          implicit={implicitOn ? implicit : null}
          nineDot={calibration !== null}
          irisOn={irisOn}
          onTouch={onTouch}
          onClose={() => setExplaining(false)}
        />
        <GazePointer
          point={point}
          visible={faceDetected}
          color={colors.pointer}
        />
      </View>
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
    : implicitOn
      ? `implicit · ${implicitCount} taps`
      : 'uncalibrated';
  const tone = !faceDetected
    ? 'yellow'
    : status === 'running'
      ? 'green'
      : 'muted';

  return (
    <View style={styles.container}>
      <StatusBar barStyle={colors.statusBar} />
      <ScrollView
        contentContainerStyle={styles.content}
        indicatorStyle={colors.scrollIndicator}
      >
        <View style={styles.hero}>
          <Logo size={64} />
          <Text style={styles.heroName}>react-native-gaze</Text>
          <Text style={styles.heroText}>
            Know where your users are looking.
          </Text>
          <Text style={styles.tagline}>
            On-device eye gaze tracking for React Native. The teal dot follows
            your eyes; tap things while looking at them to sharpen it.
          </Text>
          <View style={styles.badges}>
            <Badge label={`v${libraryVersion}`} />
            <Badge
              label={Platform.OS === 'ios' ? 'ARKit' : 'MediaPipe'}
              tone="muted"
            />
          </View>
        </View>

        <Card title="Live tracking">
          <View style={styles.badges}>
            <Badge
              label={faceDetected ? 'Face in view' : 'No face'}
              tone={tone}
            />
            <Badge
              label={mode}
              tone={calibration || implicitOn ? 'brand' : 'muted'}
            />
          </View>
          <Readout
            rows={[
              ['status', status],
              ['model', point?.sample.estimator ?? '—'],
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
              ...(calibration
                ? ([
                    [
                      'fit error',
                      `${(calibration.trainingError * 100).toFixed(1)}% of screen`,
                    ],
                  ] as [string, string][])
                : []),
            ]}
          />
          {error ? (
            <Callout kind="danger">
              {error.code}: {error.message}
            </Callout>
          ) : null}
        </Card>

        <Card icon={light ? '☀️' : '🌙'} title="Display">
          <SwitchRow
            label="Light mode"
            value={light}
            onValueChange={onLightChange}
          />
          <Text style={ui.note}>
            {light
              ? 'On: a mostly white screen lights your face, which helps the camera in a dim room. Calibration dots appear on white.'
              : 'Off: the dark theme. In a dim room, light mode lights your face and can help the camera.'}
          </Text>
        </Card>

        <Card icon="🔬" title="How it works">
          <Text style={ui.note}>
            Every step from the camera to the dot, in detail: the gaze model,
            the iris experiment, calibration and smoothing, with live values and
            what has been measured so far.
          </Text>
          <Button
            label="Read it"
            variant="alt"
            onTouch={onTouch}
            onPress={() => setExplaining(true)}
          />
        </Card>

        <Card icon="🎯" title="Gaze buttons">
          <Text style={ui.note}>
            Six large buttons you press by looking at one for 0.8 s, built on
            useGaze in this example's GazeButtons.tsx.
          </Text>
          <Button
            label="Try it"
            onTouch={onTouch}
            onPress={() => setButtons(true)}
          />
        </Card>

        <Card icon="🧭" title="Calibration">
          {Platform.OS === 'ios' ? (
            <>
              <SwitchRow
                label="Iris model (experimental)"
                value={irisOn}
                onValueChange={setIrisOn}
              />
              <Text style={ui.note}>
                {irisOn
                  ? point?.sample.estimator === 'iris'
                    ? 'On: the iris centre in each eye image is part of the model. Switching recalibrates. The 9-dot calibration uses the built-in model.'
                    : 'On, but not running: copy iris_landmark.mlpackage into the app’s Documents folder.'
                  : 'Off: the built-in ARKit model.'}
              </Text>
            </>
          ) : null}
          <SwitchRow
            label="Implicit calibration"
            value={implicitOn}
            onValueChange={setImplicitOn}
          />
          <Text style={ui.note}>
            {implicitOn && calibration
              ? 'Paused: the 9-dot feature calibration is set and takes precedence.'
              : implicitOn
                ? `Starts from the 5-dot calibration and learns from every tap: look at what you tap. ${implicitCount} taps learned.`
                : 'Off: the built-in model is used as is.'}
          </Text>
          <View style={styles.buttonRow}>
            <Button
              label="5-dot calibration"
              onTouch={onTouch}
              onPress={() => setQuickCalibrating(true)}
            />
            <Button
              label={calibration ? 'Redo 9-dot' : '9-dot calibration'}
              variant="alt"
              onTouch={onTouch}
              onPress={() => setCalibrating(true)}
            />
          </View>
          {implicitCount > 0 || calibration ? (
            <View style={styles.buttonRow}>
              {implicitCount > 0 ? (
                <Button
                  label="Reset implicit"
                  variant="danger"
                  onTouch={onTouch}
                  onPress={() => {
                    implicit.reset();
                    saveImplicit(implicit);
                    setImplicitCount(0);
                  }}
                />
              ) : null}
              {calibration ? (
                <Button
                  label="Clear 9-dot"
                  variant="danger"
                  onTouch={onTouch}
                  onPress={() => setCalibration(null)}
                />
              ) : null}
            </View>
          ) : null}
        </Card>

        <Card icon="📊" title="Benchmark">
          <Text style={ui.note}>
            Accuracy, CPU and latency tests, and data collection for model
            development. Results are shared as JSON.
          </Text>
          <Button
            label="Open benchmark"
            variant="alt"
            onTouch={onTouch}
            onPress={() => setBenchmarking(true)}
          />
        </Card>

        <View style={styles.footer}>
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
          <Text style={[ui.note, styles.center]}>
            Released under the MIT License. Every frame stays on this device.
          </Text>
        </View>
      </ScrollView>
      <GazePointer
        point={point}
        visible={faceDetected}
        color={colors.pointer}
      />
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
