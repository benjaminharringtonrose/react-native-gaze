// "How it works": a long, plain-language walk through everything between the
// front camera and the teal dot, as the library and this example do it today.
// The numbers quoted come from benchmarks/README.md and the constants in
// ios/RNGazeTracker.mm, ios/RNGazeIris.mm and src/. Keep them in step.
import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import type {
  GazePoint,
  ImplicitCalibration,
  NormalizedPoint,
} from 'react-native-gaze';
import { mono, radius, themedStyles } from './theme';
import { Body, Callout, Card, H2, Note, Page, Readout } from './ui';

type Props = {
  point: GazePoint | null;
  faceDetected: boolean;
  /** The app's implicit calibration, when it is in use. */
  implicit: ImplicitCalibration | null;
  /** True when a 9-dot calibration is set (it takes precedence). */
  nineDot: boolean;
  irisOn: boolean;
  /** Shows the title and a Back link (when not inside the app's frame). */
  onClose?: () => void;
  onTouch?: (event: { nativeEvent: { pageX: number; pageY: number } }) => void;
};

const deg = (rad: number) => `${((rad * 180) / Math.PI).toFixed(1)}°`;
const pct = (p: NormalizedPoint) =>
  `x ${(p.x * 100).toFixed(1).padStart(5)}%  y ${(p.y * 100)
    .toFixed(1)
    .padStart(5)}%`;

export function HowItWorks({
  point,
  faceDetected,
  implicit,
  nineDot,
  irisOn,
  onClose,
  onTouch,
}: Props) {
  const styles = useStyles();
  const ios = Platform.OS === 'ios';
  const s = point?.sample;
  const raw = s ? { x: s.estimateX, y: s.estimateY } : null;
  const corrected = raw && implicit && !nineDot ? implicit.apply(raw) : raw;
  const c = implicit?.correction;

  return (
    <Page
      title={onClose ? 'How it works' : undefined}
      onClose={onClose}
      onTouch={onTouch}
    >
      <Body>
        Everything between the front camera and the teal dot, step by step: what
        each step does, why it is there, and how well it works so far. Nothing
        here is simplified away; the numbers are the ones the code uses and the
        ones measured on a real phone.
      </Body>

      <Card icon="📡" title="Right now, on this phone">
        <Note>
          Live values for each step below, updated every frame. Look around the
          screen and watch them change.
        </Note>
        <Readout
          rows={[
            ['face', faceDetected ? 'in view' : 'not in view'],
            ['model', s?.estimator ?? (ios ? '—' : 'mediapipe')],
            ...(ios
              ? ([['iris switch', irisOn ? 'on' : 'off']] as [string, string][])
              : []),
            [
              'distance',
              s && s.faceDistance > 0
                ? `${(s.faceDistance * 100).toFixed(1)} cm`
                : '—',
            ],
            ['head yaw', s ? deg(s.headYaw) : '—'],
            ['head pitch', s ? deg(s.headPitch) : '—'],
            ['head roll', s ? deg(s.headRoll) : '—'],
            [
              'blink L/R',
              s
                ? `${s.leftEyeBlink.toFixed(2)} / ${s.rightEyeBlink.toFixed(2)}`
                : '—',
            ],
            ['1 model', raw ? pct(raw) : '—'],
            [
              '2 personal',
              nineDot
                ? '9-dot model'
                : corrected && implicit
                  ? pct(corrected)
                  : 'off',
            ],
            [
              '3 smoothed',
              point ? pct({ x: point.normalizedX, y: point.normalizedY }) : '—',
            ],
            [
              'dot (pt)',
              point ? `x ${point.x.toFixed(0)}  y ${point.y.toFixed(0)}` : '—',
            ],
            ...(c && !nineDot
              ? ([
                  [
                    'stretch',
                    `x ×${c.x.scale.toFixed(2)}  y ×${c.y.scale.toFixed(2)}`,
                  ],
                  [
                    'shift',
                    `x ${(c.x.offset * 100).toFixed(1)}%  y ${(
                      c.y.offset * 100
                    ).toFixed(1)}%`,
                  ],
                  ['taps', String(implicit?.count ?? 0)],
                ] as [string, string][])
              : []),
          ]}
        />
        <Note>
          Screen positions are fractions of the screen: x 0% is the left edge,
          100% the right; y 0% is the top, 100% the bottom. “1 model” is the
          gaze model’s own guess, “2 personal” after your calibration, “3
          smoothed” is where the dot is drawn.
        </Note>
      </Card>

      <H2>The big picture</H2>
      <Body>About 30 times a second the app goes through the same chain:</Body>
      <Steps
        items={[
          'The front camera sees your face. On iPhone, ARKit and the TrueDepth (Face ID) camera turn each frame into a 3D face: where the head is, which way it points, where each eyeball is and which way ARKit thinks it is turned, plus about 50 “blendshapes” (how far each eyelid is closed, how much each eye looks up, down, in or out).',
          'A small mathematical model turns those measurements into the direction each eye is actually looking. This is the part this project has been improving.',
          'Each eye’s line of sight is followed until it hits the plane of the phone’s screen. The two hits are averaged and converted to a point on the screen.',
          'A personal correction (your 5-dot calibration and launch re-centre, plus taps when “Learn from taps” is on, or the 9-dot calibration) removes what is left of the error for you, in your posture.',
          'A smoothing filter takes out the tiny frame-to-frame jitter without making the dot slow.',
          'The app draws the dot, and the gaze buttons check where it rests.',
        ]}
      />
      <Body>
        No picture ever leaves the phone, and no picture is kept: each camera
        frame is used and then thrown away. (The one exception is the Benchmark
        screen’s Collect test, which can save small eye images to the app’s own
        storage when you turn that on, for research.)
      </Body>

      <H2>1 · Seeing the face</H2>
      {ios ? (
        <>
          <Body>
            On iPhone the library runs an ARKit face-tracking session
            (ARFaceTrackingConfiguration). For every camera frame ARKit hands
            back a face anchor: a 3D mesh of your face fitted to the TrueDepth
            camera’s depth image, its position and rotation, a position and
            rotation for each eyeball, a “look-at” point, and the blendshapes.
            All of this comes from Apple; the library does not run its own face
            detector on iPhone.
          </Body>
          <Body>
            Frames arrive at the camera’s rate (often 60 a second). The library
            processes at most 30 a second by default (maxFrameRate) and skips
            the rest. In the default “efficient” mode it also asks ARKit for the
            slowest camera format that still delivers 30, to save battery;
            “responsive” mode keeps ARKit’s default for the lowest delay.
          </Body>
        </>
      ) : (
        <Body>
          On Android the library uses the front camera (CameraX) and Google’s
          MediaPipe Face Landmarker, which finds 478 points on the face,
          including the outline of each eye and the centre of each iris, plus
          the head’s rotation. Android phones have no depth camera, so the gaze
          model there is a rough one and calibration matters more. The rest of
          this page describes iPhone in detail; steps 4 to 6 are the same on
          both.
        </Body>
      )}

      <H2>2 · Putting everything in one coordinate system</H2>
      <Body>
        Everything is converted into “view space”, measured in metres with the
        camera at the origin: x points to your right as you look at the screen,
        y points up, and z points out of the screen toward your face. The screen
        itself is the flat plane z = 0, hanging down from the camera.
      </Body>
      <Body>From the face anchor the library takes, in view space:</Body>
      <Bullets
        items={[
          'The centre of each eyeball (a 3D point).',
          'The direction each eye is turned, according to ARKit (a 3D arrow).',
          'The direction the face points (the face’s own forward axis).',
          'Six blendshapes per eye, each 0 to 1: look up, look down, look in (toward the nose), look out, squint and wide.',
        ]}
      />
      <Body>
        Directions are then described by two angles, like a compass and a tilt:
        yaw (turning left and right) and pitch (tilting up and down), both
        measured toward the screen.
      </Body>
      <Code>
        {'yaw   = atan2(d.x, d.z)\npitch = atan2(d.y, √(d.x² + d.z²))'}
      </Code>
      <Body>
        Head yaw and pitch come from the face’s forward direction. Eye yaw and
        pitch are the eye’s direction minus the head’s, so they describe how far
        the eye is turned inside the head.
      </Body>

      <H2>3 · Why ARKit’s own eye direction is not enough</H2>
      <Body>
        The obvious approach is to take ARKit’s eye directions (or its look-at
        point) and see where they hit the screen. That is what the very first
        version did, and on an iPhone 17 it was off by 8.9 cm on average, about
        16° of visual angle: most of the screen’s height.
      </Body>
      <Body>
        Recordings showed why. ARKit reports each eye’s rotation at only about a
        half to a third of the real angle, and with an offset that changes when
        you tilt your head. ARKit’s eye angles come from its face model, not
        from finding the pupil in the image, so they are smooth and stable but
        too timid. The error was almost entirely a consistent bias (8.9 cm), not
        noise: the frame-to-frame jitter was only 0.06 cm. A consistent error
        can be learned and removed, which is what the next step does.
      </Body>

      <H2>4 · The gaze model</H2>
      <Body>
        For each eye separately, the library computes the real gaze angles as a
        weighted sum of 11 inputs:
      </Body>
      <Code>
        {
          'gaze yaw   = w₀ + w₁·headYaw + w₂·headPitch\n           + w₃·eyeYaw + w₄·eyePitch\n           + w₅·lookUp + w₆·lookDown + w₇·lookIn\n           + w₈·lookOut + w₉·squint + w₁₀·wide\ngaze pitch = the same 11 inputs, other weights'
        }
      </Code>
      <Body>
        That is 22 numbers per eye (11 for yaw, 11 for pitch), 44 in all. They
        were found offline by benchmarks/analysis/fit_gaze.py: you looked at
        dots at known places on the screen in 8 recorded sessions (sitting,
        standing, lying down, phone near and far), and a ridge regression (a
        least-squares fit that is discouraged from using extreme weights) picked
        the numbers that put the gaze closest to the dots. They are compiled
        into the app as constants (kLeftEyeModel, kRightEyeModel in
        RNGazeTracker.mm).
      </Body>
      <Body>
        Some of the weights say exactly what the recordings showed. For the left
        eye, the gaze yaw gets 1.64 × ARKit’s eye yaw: ARKit’s eye turn is
        boosted by about 64% beyond its face value (plus help from the
        blendshapes, which also move with the eye). The head’s own yaw and pitch
        enter with weights near 1, because turning your head turns your gaze
        with it. The lid shapes (squint, wide, look down) mostly move the
        vertical angle, because the lids follow the eye up and down.
      </Body>
      <Body>
        Each eye’s gaze direction is then followed from that eyeball’s centre
        until it reaches the screen plane z = 0:
      </Body>
      <Code>
        {
          'direction = (tan yaw, tan pitch / cos yaw, 1)\nt = −eye.z\nhit = eye.xy + t · direction.xy'
        }
      </Code>
      <Body>
        The two eyes’ hit points are averaged. The average is in metres relative
        to the camera, so it is converted to screen points: the camera sits
        about 18 points above the top of the screen area, the screen centre is
        half the screen width to its side, and iPhone screens have about 153
        points per inch (163 on older 2× screens). The result is divided by the
        screen size to give the 0–100% position in the live readout (“1 model”).
        It is allowed to run off the screen (down to −100% and up to 200%)
        rather than being pinned to the edge, so the next step can still correct
        it.
      </Body>
      <Callout>
        With this model, on fresh recordings it was not fitted to, the average
        error dropped from 8.9 cm to 2.1 cm (3.6°) at 33 cm from the face, and
        the bottom row of the screen, which the first version could not reach at
        all, is tracked. It is fitted to one person so far; other people will
        usually see a larger error until the personal correction kicks in.
      </Callout>

      {ios ? (
        <>
          <H2>4b · The iris model (experimental)</H2>
          <Body>
            ARKit never actually looks for your pupil, which limits the model
            above. The iris model, behind the “Iris model” switch in ⚑ Feature
            flags, adds what the camera really sees: where the iris is in each
            eye. It is on by default in this app, but only runs if the model
            file has been copied onto the phone; otherwise the model above runs.
          </Body>
          <Body>How it finds the iris, every frame and for each eye:</Body>
          <Steps
            items={[
              'Cut out the eye. A square 36 mm on a side is laid on your face, centred 10 mm in front of the eyeball’s centre (about where the iris sits) and turning with your head. It is sampled from the camera’s black-and-white (luma) image at 144 × 144 pixels, 0.25 mm per pixel, which is about the camera’s own resolution at 30 cm, so no detail is lost. Because the square is fixed to the face, tilting or turning your head does not move the eye around inside it.',
              'Prepare it for the network. The 144-pixel square is padded on every side (by repeating its edge pixels) to 274 pixels, so the eye takes up the share of the picture the network was trained on. The left eye is flipped left-to-right, because the network expects a right-side eye. The result is shrunk to 64 × 64 pixels by averaging (area resampling), and the grey value is copied into red, green and blue, scaled to 0–1.',
              'Run the network. This is Google MediaPipe’s iris_landmark network (Apache 2.0), converted to Apple’s Core ML format so it runs on the phone’s Neural Engine or GPU. It returns 5 iris points; the library uses the first, the iris centre.',
              'Map it back. The centre is scaled back up to the 274-pixel picture, un-flipped for the left eye, the padding is removed, and it is converted to millimetres from the middle of the eye square: x to the right, y down.',
            ]}
          />
          <Body>
            The iris centre (divided by 12 mm) is added to the 11 inputs, along
            with its two squares and the product of its x and y. The squares let
            the mapping bend: near the corners of the eye the iris moves less
            for the same turn of the eye, because the eyeball is round. So each
            eye has 16 inputs and 32 weights, fitted the same way on 7 recorded
            sessions that saved eye images (kLeftIrisModel, kRightIrisModel). An
            iris reading outside what those sessions saw (plus 1 mm) is clamped,
            so one bad detection can't fling the dot to a corner.
          </Body>
          <Body>
            What it gained on the recordings, average error in cm (each session
            scored by a model fitted without it):
          </Body>
          <Readout
            rows={[
              ['', 'iris · built-in'],
              ['no calib', '1.50 · 2.88'],
              ['5-dot', '1.19 · 1.78'],
            ]}
          />
          <Body>
            The squared terms took off about 0.06 cm before calibration and 0.07
            after (it was 1.56 and 1.26 without them). Two other ideas did not
            help: measuring the iris from the corners of the eye instead of from
            the cut-out square (worse: 1.80 before calibration, 1.54 after; the
            corners MediaPipe finds jitter more than the square drifts), and
            trusting the eye nearer the camera more when the head turns.
          </Body>
          <Body>
            It roughly halves the uncalibrated error. The goal set for it (0.9
            cm after a 5-dot calibration, and staying within 1 cm when you open
            your eyes wide or narrow them) was not reached, so it is not on by
            default.
          </Body>
          <Body>
            The main problem is the eyelids. When you open your eyes wide or
            squint, the estimate moves by 1 to 1.6 cm even though you are
            looking at the same spot (2.9 to 3.5 cm for the built-in model, so
            still better). The lids cover part of the iris, which moves the
            centre the network sees, and ARKit’s blendshapes do not describe the
            lids precisely enough to undo it. Two fixes were tried and did not
            help: fitting the iris edge only where the lids leave it uncovered
            (in dim, shadowed eye corners there was no usable edge in half the
            frames), and feeding measured lid openness into the model.
          </Body>
          <Body>
            The phone’s version of this was checked against the research version
            on a Mac: the same C++ code run over 6 recorded sessions (over
            11,000 frames) found the same iris centres as the offline Python to
            within 0.19 mm, less than one pixel. So when the live iris model
            misbehaves, the cause is the conditions (light, focus, distance),
            not the code. It needs a well-lit face: in a dim room the eye images
            are dark and noisy and the iris centre wanders.
          </Body>
          <Note>
            Setup for research builds: copy iris_landmark.mlpackage into the
            app’s Documents folder (see “Trying the iris model on a phone” in
            benchmarks/README.md). The first start compiles it once and keeps
            the compiled copy. The live readout’s “model” row says “iris” when
            it is running and “arkit” when not.
          </Note>
        </>
      ) : null}

      <H2>5 · Making it yours: calibration</H2>
      <Body>
        Faces, eyes and the way people hold a phone differ, so a model fitted on
        one person is off by a consistent amount for someone else, or in a new
        posture. This example offers three ways to correct that.
      </Body>

      <Text style={styles.h3}>
        5-dot calibration (runs at the first launch)
      </Text>
      <Body>
        A dot appears in the centre and then near each corner (10% in from the
        edges). For each dot the app waits 0.7 s for your eyes to land, then
        records 1 s of the model’s estimates and takes the median (the middle
        value, which ignores the odd blink or glance). A dot needs at least 8
        frames with your face in view to count, and the calibration needs 3 of
        the 5 dots. The pairs “where the model said” and “where the dot was”
        then seed the implicit calibration below, replacing whatever it had
        learned before (your posture may have changed).
      </Body>

      <Text style={styles.h3}>Re-centre (runs at every later launch)</Text>
      <Body>
        Two dots, above and below the centre, timed like the 5-dot calibration.
        From one session to the next the estimate mostly shifts: ARKit places
        your eyes a little differently each time, and the iris model reads the
        iris against that place, so 1 mm there moves the dot by 3 to 5 cm. A
        shift needs only one or two points to measure, while the stretch needs
        the corners. So the re-centre keeps the stretch already learned and
        measures only the shift. It moves every saved observation by that shift,
        so taps keep refining from there instead of pulling it back.
      </Body>
      <Body>
        On the recorded sessions (calibrated in one session, used in another),
        average error in cm:
      </Body>
      <Readout
        rows={[
          ['saved, as is', '2.99'],
          ['2-dot re-centre', '1.45'],
          ['fresh 5-dot', '1.29'],
        ]}
      />
      <Body>
        “Full 5-dot” on the re-centre screen runs the full calibration instead,
        for a new position.
      </Body>

      <Text style={styles.h3}>
        Implicit calibration (learns from taps, off by default)
      </Text>
      <Body>
        When you tap something, you are almost always looking at it. Every tap
        in this app is used as a free calibration point: the app takes the
        model’s estimates from the 0.4 s before your finger landed, takes their
        median, and compares it with where you tapped.
      </Body>
      <Body>
        The correction it learns is simple: for each axis, a stretch and a shift
        around the screen centre.
      </Body>
      <Code>
        {
          'corrected = stretch · (estimate − 50%) + 50% + shift\n(x and y each have their own stretch and shift)'
        }
      </Code>
      <Bullets
        items={[
          'Cautious: the fit is pulled toward “no change”, so one or two taps only move it a little. A tap near the edge counts most for the stretch, because a stretch barely moves the centre.',
          'Forgetful: each new tap keeps 90% of the weight of what came before, so roughly the last 10 taps matter and it follows you when you change how you sit or hold the phone.',
          'Sceptical: a tap more than 250 points (about 4 cm) from where the gaze currently is gets ignored; you were probably not looking at what you tapped.',
          'Never mirrored: the stretch cannot go below 0.2. A bad calibration once produced a negative horizontal stretch, which swapped left and right; that can no longer happen, and saved calibrations are re-checked when loaded.',
          'Saved on the phone, so it carries on where it left off at the next launch. “Reset taps” on the Calibration screen clears it.',
          'Full horizontal reach (a feature flag, on by default): the stretch with the least average error leaves the dot about 15% short of the left and right edges, because noisy estimates pull a least-squares fit toward the middle. A stretch fitted the other way round (how far the estimate moves per unit of eye movement, then inverted) makes the dot travel as far as your eyes, but on some sessions it overshoots, up to 112% of the way. With the flag on, the app goes halfway between the two. On recordings with the iris model: 91% of the way on average (at most 103%) instead of 85%, for 0.65 cm horizontal error instead of 0.63.',
        ]}
      />
      <Callout>
        On a phone run, 12 taps took the average error from 1.53 cm to 0.98 cm.
      </Callout>

      <Text style={styles.h3}>9-dot calibration (the library’s full one)</Text>
      <Body>
        GazeCalibrationView shows a 3 × 3 grid (10%, 50% and 90% across and
        down) with the same 0.7 s settle and 1 s recording per dot. Instead of a
        stretch and shift, it fits a separate model from six signals (the
        model’s x and y estimate, ARKit’s look-at point x and y, head yaw and
        pitch), each also squared to allow gentle curves, standardised, and
        fitted with ridge regression. It is more flexible, so it needs a careful
        calibration and does not learn from taps. While it is set it takes
        precedence over the implicit calibration (the “2 personal” row reads
        “9-dot model”).
      </Body>

      <H2>6 · Smoothing</H2>
      <Body>
        Even a perfect estimate shakes slightly from frame to frame. The library
        uses a One Euro filter: a smoothing filter that smooths heavily while
        the gaze is still and lightly while it moves. Its cut-off frequency
        starts at 1 Hz and rises by 0.3 Hz for each screen width per second of
        movement, so reading a word gives a steady dot and a jump across the
        screen still arrives quickly. It resets when your face leaves the
        camera. On the phone it reduced the jitter from 0.15 cm to 0.06 cm.
      </Body>

      <H2>7 · Using the gaze</H2>
      <Body>
        The teal dot (GazePointer) is drawn at the smoothed point. The Gaze
        buttons screen presses a button when the dot stays on it for 0.8 s, and
        forgives the dot slipping off for up to 0.2 s, which hides jitter at the
        button’s edge. Those buttons are large on purpose: with an error around
        1–2 cm, a target needs to be at least that big to hit reliably.
      </Body>

      <H2>What is known, in short</H2>
      <Bullets
        items={[
          'Biggest win so far: correcting ARKit’s timid eye angles with a fitted model (8.9 cm → 2.1 cm).',
          'Personal correction from a 5-dot calibration and taps brings it to around 1 cm for the person the model was fitted to.',
          'The iris model sees the pupil itself and halves the uncalibrated error on recordings, but the eyelids still pull it around and it needs good light. It stays an experiment.',
          'All models so far were fitted to one person on one iPhone. More people, more phones and more lighting conditions are the next things that would make it better for everyone.',
          'Distance on the screen depends on how far away you are: 1 cm at 30 cm from your eyes is about 1.9° of visual angle.',
        ]}
      />
      <Note>
        Sources in the repository: ios/RNGazeTracker.mm (camera, gaze model, eye
        crops), ios/RNGazeIris.mm (iris network), src/useGaze.ts (the chain),
        src/implicitCalibration.ts, src/calibration.ts, src/filter.ts, and
        benchmarks/README.md for every measurement quoted here.
      </Note>
    </Page>
  );
}

function Steps({ items }: { items: string[] }) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {items.map((text, i) => (
        <View key={i} style={styles.item}>
          <Text style={styles.marker}>{i + 1}.</Text>
          <Text style={styles.itemText}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

function Bullets({ items }: { items: string[] }) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {items.map((text, i) => (
        <View key={i} style={styles.item}>
          <Text style={styles.marker}>•</Text>
          <Text style={styles.itemText}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

function Code({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.code}>
      <Text style={styles.codeText}>{children}</Text>
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    h3: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.brand1,
      marginTop: 8,
    },
    list: { gap: 8 },
    item: { flexDirection: 'row', gap: 8 },
    marker: {
      width: 20,
      fontSize: 15,
      lineHeight: 22,
      color: colors.brand1,
      fontWeight: '600',
    },
    itemText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text1 },
    code: {
      backgroundColor: colors.bgAlt,
      borderRadius: radius.sm,
      paddingVertical: 12,
      paddingHorizontal: 16,
    },
    codeText: {
      fontFamily: mono,
      fontSize: 12,
      lineHeight: 18,
      color: colors.text1,
    },
  })
);
