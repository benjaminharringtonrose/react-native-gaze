import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Gaze,
  GazeCalibrationView,
  GazePointer,
  useGaze,
  type CameraPermissionStatus,
  type GazeCalibration,
} from 'react-native-gaze';
import { Benchmark } from './Benchmark';

export default function App() {
  const supported = Gaze.isSupported();
  const [permission, setPermission] = useState<CameraPermissionStatus>(() =>
    Gaze.getCameraPermissionStatus()
  );
  const [calibrating, setCalibrating] = useState(false);
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);

  const tracking =
    supported && permission === 'granted' && !calibrating && !benchmarking;
  const { point, faceDetected, status, error } = useGaze({
    enabled: tracking,
    calibration,
  });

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
              {point.calibrated ? '(calibrated)' : '(uncalibrated)'}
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
        <Button
          label={calibration ? 'Recalibrate' : 'Calibrate'}
          onPress={() => setCalibrating(true)}
        />
        <Button label="Benchmark" onPress={() => setBenchmarking(true)} />
        {calibration ? (
          <Button
            label="Clear calibration"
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

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.button} onPress={onPress}>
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
