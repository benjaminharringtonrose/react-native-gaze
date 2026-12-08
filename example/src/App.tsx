import { useEffect, useState } from 'react';
import {
  Pressable,
  Settings,
  StyleSheet,
  Switch,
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
import { QuickCalibration } from './QuickCalibration';

// Saved on the device (iOS NSUserDefaults) between launches.
const IMPLICIT_KEY = 'rngaze.example.implicitCalibration';
const IMPLICIT_ON_KEY = 'rngaze.example.implicitOn';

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

export default function App() {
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
  // A per-axis shift and stretch of the built-in model's estimate, seeded by
  // the quick calibration and refined by every tap. Kept when switched off.
  const [implicit] = useState(loadImplicit);
  const [implicitOn, setImplicitOnState] = useState(loadImplicitOn);
  const [implicitCount, setImplicitCount] = useState(() => implicit.count);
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
        <Text style={styles.title}>Gaze tracking is not supported here.</Text>
        <Text style={styles.body}>
          iOS needs a TrueDepth (Face ID) camera; Android needs a front camera.
        </Text>
      </Centered>
    );
  }

  if (permission !== 'granted') {
    return (
      <Centered>
        <Text style={styles.title}>Camera access</Text>
        <Text style={styles.body}>
          Gaze is computed on this device from the front camera. No images leave
          the phone.
        </Text>
        <Button
          label={permission === 'denied' ? 'Permission denied' : 'Allow camera'}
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

  return (
    <View style={styles.container}>
      <View style={styles.panel}>
        <Text style={styles.title}>react-native-gaze</Text>
        <Text style={styles.body}>Status: {status}</Text>
        <Text style={styles.body}>Face: {faceDetected ? 'yes' : 'no'}</Text>
        {point ? (
          <>
            <Text style={styles.body}>
              Gaze: {point.x.toFixed(0)}, {point.y.toFixed(0)}{' '}
              {point.calibrated
                ? '(calibrated)'
                : implicitOn
                  ? '(implicit)'
                  : '(uncalibrated)'}
            </Text>
            <Text style={styles.body}>
              Blink L/R: {point.sample.leftEyeBlink.toFixed(2)} /{' '}
              {point.sample.rightEyeBlink.toFixed(2)}
            </Text>
          </>
        ) : null}
        {calibration ? (
          <Text style={styles.body}>
            Calibration error: {(calibration.trainingError * 100).toFixed(1)}%
            of screen
          </Text>
        ) : null}
        {error ? (
          <Text style={styles.error}>
            {error.code}: {error.message}
          </Text>
        ) : null}
        <View style={styles.row}>
          <Switch value={implicitOn} onValueChange={setImplicitOn} />
          <Text style={styles.body}>
            Implicit calibration
            {implicitOn ? ` · ${implicitCount} taps learned` : ''}
          </Text>
        </View>
        {implicitOn && calibration ? (
          <Text style={styles.note}>
            Paused: the 9-dot feature calibration is set and takes precedence.
          </Text>
        ) : implicitOn ? (
          <Text style={styles.note}>
            Starts from the 5-dot calibration and learns from every tap: look at
            what you tap.
          </Text>
        ) : null}
        {implicitCount > 0 ? (
          <Button
            label="Reset implicit calibration"
            onTouch={onTouch}
            onPress={() => {
              implicit.reset();
              saveImplicit(implicit);
              setImplicitCount(0);
            }}
          />
        ) : null}
        <Button
          label="Gaze buttons"
          onTouch={onTouch}
          onPress={() => setButtons(true)}
        />
        <Button
          label="Calibrate (5 dots)"
          onTouch={onTouch}
          onPress={() => setQuickCalibrating(true)}
        />
        <Button
          label={
            calibration
              ? 'Redo 9-dot feature calibration'
              : '9-dot feature calibration'
          }
          onTouch={onTouch}
          onPress={() => setCalibrating(true)}
        />
        <Button
          label="Benchmark"
          onTouch={onTouch}
          onPress={() => setBenchmarking(true)}
        />
        {calibration ? (
          <Button
            label="Clear 9-dot calibration"
            onTouch={onTouch}
            onPress={() => setCalibration(null)}
          />
        ) : null}
      </View>
      <GazePointer point={point} />
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={[styles.container, styles.centered]}>{children}</View>;
}

function Button({
  label,
  onPress,
  onTouch,
}: {
  label: string;
  onPress: () => void;
  onTouch?: (event: { nativeEvent: { pageX: number; pageY: number } }) => void;
}) {
  return (
    <Pressable style={styles.button} onPressIn={onTouch} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  panel: {
    marginTop: 80,
    marginHorizontal: 24,
    gap: 6,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 8,
  },
  body: {
    fontSize: 15,
    color: '#333',
  },
  error: {
    color: '#c00',
  },
  note: {
    fontSize: 13,
    color: '#666',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  button: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#007aff',
    alignSelf: 'flex-start',
  },
  buttonText: {
    color: '#fff',
    fontWeight: '600',
  },
});
