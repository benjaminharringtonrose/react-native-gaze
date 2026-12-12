import { useState, type ReactNode } from 'react';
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
  useGaze,
  type CameraPermissionStatus,
} from 'react-native-gaze';
import { Benchmark } from './Benchmark';
import { FeelTest } from './FeelTest';
import { GazeButtons } from './GazeButtons';
import { HowItWorks } from './HowItWorks';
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

// Settings saved on the device (iOS NSUserDefaults) between launches. The
// iris flag got a new default (on); a new key so existing installs start
// from it once.
const IRIS_KEY = 'rngaze.example.irisModel.v2';
const LIGHT_KEY = 'rngaze.example.lightMode';
// Every button is a GazeTarget (the library's GazePressable): the gaze
// highlights the one it is on. Press by looking (dwell) everywhere, off by
// default: a menu you are reading would press itself.
const LOOK_TO_PRESS_KEY = 'rngaze.example.lookToPress';

type Section = 'home' | 'learn' | 'about';

/** A saved boolean flag, or `fallback` when none is saved. */
function loadFlag(key: string, fallback: boolean): boolean {
  try {
    const saved = Settings.get(key);
    return typeof saved === 'boolean' ? saved : fallback;
  } catch {
    return fallback;
  }
}

// On by default (iOS). Without the model file on the phone the built-in
// model runs anyway.
function loadIrisOn(): boolean {
  return loadFlag(IRIS_KEY, true);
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
  const [benchmarking, setBenchmarking] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const [feelTesting, setFeelTesting] = useState(false);
  const [buttons, setButtons] = useState(false);
  // The section shown in the app's frame (the drawer switches it).
  const [section, setSection] = useState<Section>('home');
  // Research: the experimental iris model (iOS). On by default.
  const [irisOn, setIrisOnState] = useState(loadIrisOn);
  const setIrisOn = (on: boolean) => {
    setIrisOnState(on);
    try {
      Settings.set({ [IRIS_KEY]: on });
    } catch {}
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
  const tracking =
    supported &&
    permission === 'granted' &&
    !benchmarking &&
    !collecting &&
    // Nothing on How it works uses the gaze, so the camera is off there.
    section !== 'learn';
  const { point, faceDetected, status, error } = useGaze({
    enabled: tracking,
    irisModel: irisOn,
  });

  // Every screen's buttons are gaze targets.
  const targets = (node: ReactNode) => (
    <GazeTargetProvider
      point={tracking && faceDetected ? point : null}
      dwell={lookToPress}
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
          hint: 'Light mode, iris model, look to press',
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
          <Text style={styles.tagline}>The teal dot follows your eyes.</Text>
        </View>

        <Card>
          <View style={styles.badges}>
            <Badge
              label={faceDetected ? 'Face in view' : 'No face'}
              tone={tone}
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
          <Button label="Gaze buttons" onPress={() => setButtons(true)} />
        </View>
        <Text style={ui.note}>
          More in the menu (top left): how it works, the benchmark and settings.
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
                in a dim room.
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
                      ? 'On: the iris centre in each eye image is part of the model.'
                      : 'On, but not running: copy iris_landmark.mlpackage into the app’s Documents folder.'
                    : 'Off: the built-in ARKit model. On by default.'}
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
