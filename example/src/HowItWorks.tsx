// "How it works": a long, plain-language walk through everything between the
// front camera and the teal dot, as the library and this example do it today,
// with diagrams (diagrams.tsx). The numbers quoted come from
// benchmarks/analysis/iris_calibrate.py, benchmarks/README.md and the
// constants in ios/RNGazeTracker.mm, ios/RNGazeIris.mm and src/. Keep them in
// step.
import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { mono, radius, themedStyles } from './theme';
import {
  AnglesDiagram,
  BarChart,
  CalibrationLayersDiagram,
  CurveDiagram,
  DotTimelineDiagram,
  DwellDiagram,
  EyeCropDiagram,
  FiveDotsDiagram,
  FrameRateDiagram,
  IrisOffsetDiagram,
  PairedBars,
  PenaltyDiagram,
  PipelineDiagram,
  ReachDiagram,
  ResidualDiagram,
  SideViewDiagram,
  SmoothingDiagram,
  StretchShiftDiagram,
  Table,
  TapWindowDiagram,
  TimidArkitDiagram,
  TwoEyesDiagram,
  WeightsDiagram,
} from './diagrams';
import { Body, Callout, H2, Note, Page } from './ui';

type Props = {
  /** Shows the title and a Back link (when not inside the app's frame). */
  onClose?: () => void;
  onTouch?: (event: { nativeEvent: { pageX: number; pageY: number } }) => void;
};

export function HowItWorks({ onClose, onTouch }: Props) {
  const styles = useStyles();
  const ios = Platform.OS === 'ios';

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

      <H2>The big picture</H2>
      <Body>
        About 30 times a second the app runs the same chain, from the camera to
        the teal dot. Each box below is a section of this page.
      </Body>
      <PipelineDiagram />
      <Steps
        items={[
          'The front camera sees your face. On iPhone, ARKit and the TrueDepth (Face ID) camera turn each frame into a 3D face: where the head is and which way it points, where each eyeball is and which way ARKit thinks it is turned, and 52 “blendshapes” (how far each eyelid is closed, how much each eye looks up, down, in or out).',
          'Each eye is cut out of the camera picture as a small square that is fixed to your face.',
          'A neural network finds the centre of the iris in each square.',
          'A small mathematical model (17 inputs per eye, each multiplied by a weight and added up) turns all of that into the direction each eye is actually looking.',
          'Each eye’s line of sight is followed until it hits the glass. The two hits are averaged and converted to a point on the screen.',
          'Your calibration corrects what is left of the error for you, in this posture, today.',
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
          <FrameRateDiagram />
          <Body>
            Frames arrive at the camera’s rate (often 60 a second). The library
            processes at most 30 a second by default (maxFrameRate) and skips
            the rest. In the default “efficient” mode it asks ARKit for the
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
          this page describes iPhone in detail; smoothing and the dot work the
          same on both.
        </Body>
      )}

      <H2>2 · One coordinate system</H2>
      <Body>
        Everything is converted into “view space”, measured in metres with the
        camera at the origin: x points to your right as you look at the screen,
        y points up, and z points out of the screen toward your face. The screen
        itself is the flat plane z = 0, hanging down from the camera.
      </Body>
      <SideViewDiagram />
      <Body>From ARKit’s face anchor the library takes, in view space:</Body>
      <Bullets
        items={[
          'The centre of each eyeball (a 3D point).',
          'The direction each eye is turned, according to ARKit (a 3D arrow).',
          'The direction the face points (the face’s own forward axis).',
          'Six blendshapes per eye, each 0 to 1: look up, look down, look in (toward the nose), look out, squint and wide.',
        ]}
      />
      <Body>
        Directions are described by two angles, like a compass and a tilt: yaw
        (turning left and right) and pitch (tilting up and down), both measured
        from straight at the screen.
      </Body>
      <AnglesDiagram />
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
        The obvious approach is to take ARKit’s eye directions and see where
        they hit the screen. That is what the very first version did, and on an
        iPhone 17 it was off by 8.9 cm on average, about 16° of visual angle:
        most of the screen’s height.
      </Body>
      <TimidArkitDiagram />
      <Body>
        Recordings showed why. ARKit reports each eye’s rotation at only about a
        third to a half of the real angle, with an offset that changes when you
        tilt your head. ARKit’s eye angles come from its face model, not from
        finding the pupil in the picture, so they are smooth and stable but too
        timid. The error was almost entirely a consistent bias (8.9 cm), not
        noise: the frame-to-frame jitter was only 0.06 cm. A consistent error
        can be learned and removed, which is what the gaze model does. Learning
        it from ARKit’s signals alone took the error from 8.9 cm to 2.1 cm. To
        do better, the model needed to see the eye itself.
      </Body>

      {ios ? (
        <>
          <H2>4 · Finding the iris</H2>
          <Body>
            The iris model (the “Iris model” switch in ⚑ Feature flags, on by
            default) adds what the camera really sees: where the iris is in each
            eye. It runs only if the network file has been copied onto the
            phone; otherwise the ARKit-only model runs, and the live readout’s
            “model” row says “arkit” instead of “iris”.
          </Body>
          <EyeCropDiagram />
          <Steps
            items={[
              'Cut out the eye. A square 36 mm on a side is laid on your face, centred 10 mm in front of the eyeball’s centre (about where the iris sits) and turning with your head. It is sampled from the camera’s black-and-white (luma) image at 144 × 144 pixels, 0.25 mm per pixel: about the camera’s own resolution at 30 cm, so no detail is lost. Because the square is fixed to the face, turning or tilting your head does not move the eye around inside it.',
              'Prepare it for the network. The square is padded on every side, by repeating its edge pixels, to 274 pixels, so the eye takes up the share of the picture the network was trained on. The left eye is flipped left-to-right, because the network expects a right eye. The result is shrunk to 64 × 64 pixels by averaging, and the grey value is copied into red, green and blue, scaled to 0–1.',
              'Run the network: Google MediaPipe’s iris_landmark (Apache 2.0), converted to Apple’s Core ML format so it runs on the phone’s Neural Engine or GPU. It returns 5 iris points: the centre and 4 points on the edge. The library uses the centre.',
              'Map it back: scaled up to the 274-pixel picture, un-flipped for the left eye, the padding removed, and converted to millimetres from the middle of the square, x to the right and y down.',
            ]}
          />
          <IrisOffsetDiagram />
          <Body>
            The phone’s version of this was checked against a research version
            on a Mac: over 6 recorded sessions (more than 11,000 frames) they
            found the same iris centres to within 0.19 mm, less than one pixel.
            On a live session the phone’s estimate matched the offline model to
            0.01 cm. When the live iris model misbehaves, the cause is the
            conditions (light, focus, distance), not the code: it needs a
            well-lit face, because in a dim room the eye images are dark and
            noisy and the iris centre wanders.
          </Body>

          <Text style={styles.h3}>What was tried to see the iris better</Text>
          <Body>
            One network pixel covers about 1.1 mm of your face, and a fraction
            of a millimetre of iris movement is a big change in gaze, so it
            looked like the network’s detail was the limit. These were tried,
            each on all recordings, scoring the error after calibration:
          </Body>
          <BarChart
            unit=" cm"
            max={1.8}
            labelWidth={140}
            caption="Tighter crops (smaller canvas = eye bigger in the network’s picture), error after a 5-dot calibration, 8 recordings. The standard framing (274) is best: the network was trained on that framing, and with the eye bigger its answers wobble more from frame to frame, not less (0.07 mm at 274, 0.18 mm at 96)."
            bars={[
              { label: '274 px (standard)', value: 1.36, tone: 'teal' },
              { label: '220 px', value: 1.46, tone: 'muted' },
              { label: '180 px', value: 1.38, tone: 'muted' },
              { label: '144 px (no padding)', value: 1.39, tone: 'muted' },
              { label: '120 px', value: 1.48, tone: 'muted' },
              { label: '96 px', value: 1.73, tone: 'red' },
            ]}
          />
          <Table
            rows={[
              ['Also tried', 'Result'],
              ['Iris measured from the eye corners', 'worse (1.54 vs 1.26)'],
              ['Average of all 5 iris points', 'no change'],
              ['Average over 16 sub-pixel shifts', '−0.03 cm, not worth it'],
              [
                'Apple Vision’s pupils instead',
                'same (1.57 vs 1.56), 2.5× shakier',
              ],
              ['Averaging two framings', '−0.04 cm for 2× the work'],
              ['More recordings in the fit', 'no change after calibration'],
            ]}
          />
          <Body>
            None moved the calibrated error by more than about 0.05 cm, so the
            iris reading is about as good as this network gives. What was left
            to improve was the calibration, section 7.
          </Body>
        </>
      ) : null}

      <H2>{ios ? '5' : '4'} · The gaze model</H2>
      <Body>
        For each eye separately, the gaze angles are a weighted sum of 17 inputs
        (with the iris model; the ARKit-only model uses the same inputs minus
        the five iris ones and the brows):
      </Body>
      <Code>
        {
          'gaze yaw = w₀\n  + w₁·headYaw  + w₂·headPitch\n  + w₃·irisX    + w₄·irisY\n  + w₅·eyeYaw   + w₆·eyePitch      (ARKit)\n  + w₇·lookUp   + w₈·lookDown\n  + w₉·lookIn   + w₁₀·lookOut\n  + w₁₁·squint  + w₁₂·wide\n  + w₁₃·irisX²  + w₁₄·irisY²  + w₁₅·irisX·irisY\n  + w₁₆·browInnerUp\n\ngaze pitch = the same 17 inputs, other weights'
        }
      </Code>
      <Body>
        The iris position goes in divided by 12 mm (about the eyeball’s radius,
        which makes it roughly an angle in radians). An iris reading outside the
        range seen in the recordings is clamped to it, so one bad detection
        can’t fling the dot to a corner. The squared terms let the mapping bend:
      </Body>
      <CurveDiagram />
      <Body>
        browInnerUp is how far ARKit sees the inner brows raised: the brows move
        with the upper lids, and the lids shift where the iris appears.
      </Body>
      <Body>
        So each eye has 17 weights for yaw and 17 for pitch: 68 numbers for both
        eyes. They were fitted offline (benchmarks/analysis/iris_calibrate.py)
        on 21 recorded sessions: sitting with the phone at the face and at the
        chest, standing indoors and outside, lying down, opening the eyes wide
        and narrowing them, moving the phone, and walking around. In each you
        looked at 35 to 45 dots at known places. A ridge regression (a
        least-squares fit that is discouraged from extreme weights) picked the
        weights that put the gaze closest to the dots. Inputs that barely
        changed in those recordings are left out (their weights are zero),
        because a fit can give such an input a huge weight that would throw the
        dot off the first time it does change. They are compiled into the app as
        kLeftIrisModel and kRightIrisModel in RNGazeTracker.mm.
      </Body>
      <Body>What the fitted model listens to:</Body>
      <WeightsDiagram />
      <Body>
        Head turn and the iris dominate left–right; head tilt, ARKit’s eye
        pitch, the iris height and its square dominate up–down. The two eyes
        lean on different inputs: each eye’s fit finds whatever combination
        works for that eye, and since many inputs move together (when the iris
        moves, ARKit’s eye angle and the blendshapes move too), the weight can
        land on any of them.
      </Body>

      <H2>{ios ? '6' : '5'} · From two angles to a point on the screen</H2>
      <Body>
        Each eye’s gaze direction is followed from that eyeball’s centre until
        it reaches the screen plane z = 0:
      </Body>
      <Code>
        {
          'direction = (tan yaw, tan pitch / cos yaw, 1)\nt   = −eye.z\nhit = eye.xy + t · direction.xy'
        }
      </Code>
      <TwoEyesDiagram />
      <Body>
        The average is in metres from the camera. It becomes a screen position:
        the camera sits about 18 points above the top of the screen area, the
        screen’s centre is half a screen width to its side, and iPhone screens
        have about 153 points per inch (163 on older 2× screens). Divided by the
        screen size, that gives the 0–100% position in the live readout (“1
        model”). It may run off the screen (down to −100% and up to 200%) rather
        than being pinned to the edge, so the calibration can still pull it
        back.
      </Body>
      <Callout>
        Without calibration, on recordings it was not fitted to: 2.06 cm with
        the iris model, at about 30 cm from the face. That is the model for
        everyone. The next section makes it yours.
      </Callout>

      <H2>{ios ? '7' : '6'} · Making it yours: calibration</H2>
      <Body>
        A model fitted on recordings of one person is off by a consistent amount
        for someone else, in another posture, or even for the same person on
        another day: ARKit places the eyeball a little differently each session,
        and 1 mm there moves the dot by 3 to 5 cm. Calibration measures that for
        you and corrects it. It is built in layers:
      </Body>
      <CalibrationLayersDiagram />

      <Text style={styles.h3}>Step 1 · The 5 dots</Text>
      <Body>
        At every launch the 5-dot calibration opens and waits for you to tap
        Start, so you can pick the phone up and settle into the position you
        will use. The camera is already running, and the screen tells you
        whether it sees your face.
      </Body>
      <FiveDotsDiagram />
      <DotTimelineDiagram />
      <Body>
        For each dot the app waits 0.7 s for your eyes to land, then records for
        1 s. Two things are recorded at once. In JavaScript, the model’s
        estimate for every frame (for the stretch and shift, and as a fallback).
        In the native tracker, with the iris model, each frame’s full set of
        inputs: both eyes’ 17 inputs and both eyeball positions, labelled with
        the dot. A dot needs at least 8 frames with your face in view to count.
      </Body>

      <Text style={styles.h3}>Step 2 · Adjusting the model to you</Text>
      <Body>
        This is the part that runs natively when the last dot is done
        (solveIrisCalibration in RNGazeTracker.mm). It works on the ~150
        recorded frames, for each eye separately.
      </Body>
      <Body>
        a) The angles that would have been right. For each frame the dot’s place
        on the glass is known in metres (from its screen position, the camera
        offset and the points per inch), and ARKit says where your eyeball was.
        The direction from eyeball to dot gives the yaw and pitch that would
        have hit the dot.
      </Body>
      <ResidualDiagram />
      <Body>
        b) The gap. The model’s own yaw and pitch for that frame (its 17 inputs
        times the fitted weights) are subtracted. What is left is what the
        adjustment should explain.
      </Body>
      <Code>
        {
          'gap = angle to the dot − model angle\n(yaw and pitch, every frame, each eye)'
        }
      </Code>
      <Body>
        c) Same units for every input. The inputs live on very different scales
        (head pitch varies by about 0.08 rad, iris x by 0.08, the squint
        blendshape by 0.06, iris x² by 0.01). Each is standardised: minus its
        average over the recordings, divided by its typical spread. Now a change
        of 1 means “one typical variation” for every input, so one penalty can
        be fair to all of them.
      </Body>
      <Body>
        d) The fit with a penalty. It looks for small changes Δ to the 17
        weights that close the gaps, while paying for every change:
      </Body>
      <Code>
        {
          'minimise   Σ (gap − Δ·inputs)²        over the ~150 frames\n         + 2 · frames · Σ Δᵢ²       for every input but the constant\n\n(yaw and pitch each get their own Δ)'
        }
      </Code>
      <PenaltyDiagram />
      <Body>
        Without the penalty, 17 free weights per angle would chase the noise in
        5 dots and make the model worse everywhere else. With it, the changes
        stay small unless the dots clearly ask for them. The constant (an
        overall shift of the angle) is free, because a shift is the most common
        thing a new session needs. Inputs the fitted model leaves out stay out.
      </Body>
      <Body>
        e) Solving it. The minimum is where the derivative is zero, which gives
        17 linear equations in 17 unknowns per eye (with two right-hand sides,
        yaw and pitch). They are solved directly by Gaussian elimination in a
        fraction of a millisecond. The answer is converted back from
        standardised to the model’s own units and added to the fitted weights:
        68 small changes, applied to every frame from then on.
      </Body>
      <Body>
        f) Safety checks. With fewer than 30 frames or fewer than 3 dots it does
        nothing and the calibration uses the stretch and shift alone; the same
        if any number comes out not finite. With the iris model off there is
        nothing to adjust, and only the stretch and shift are fitted.
      </Body>
      <Body>Why a penalty strength of 2, on the 9 recordings:</Body>
      <BarChart
        unit=" cm"
        max={1.4}
        labelWidth={130}
        caption="Error on the dots not used for calibration in each recording, after adjusting the model to its 5 dots, by penalty strength. Weaker overfits the 5 dots; stronger barely moves the model, and at the extreme it is the same as not adjusting. 1 to 3 are equally good; 2 sits in the middle."
        bars={[
          { label: 'strength 0.3', value: 1.29, tone: 'muted' },
          { label: 'strength 1', value: 1.23, tone: 'teal' },
          { label: 'strength 2 (used)', value: 1.23, tone: 'green' },
          { label: 'strength 3', value: 1.25, tone: 'teal' },
          { label: 'strength 10', value: 1.31, tone: 'muted' },
          {
            label: 'not adjusted',
            value: 1.33,
            tone: 'red',
            text: '1.33 (stretch & shift)',
          },
        ]}
      />

      <Text style={styles.h3}>Step 3 · Stretch and shift on top</Text>
      <Body>
        The solver then works out, with the adjusted model, where each dot now
        lands (the median over its frames) and hands those 5 pairs back to
        JavaScript. They seed the stretch and shift: for each axis, a stretch
        around the screen centre and a shift.
      </Body>
      <StretchShiftDiagram />
      <Code>
        {
          'corrected = stretch · (estimate − 50%) + 50% + shift\n(x and y each have their own stretch and shift)'
        }
      </Code>
      <Body>
        Why both layers? The adjustment fits angles in a least-squares way, and
        least squares on noisy estimates always pulls toward the middle: on its
        own the adjusted model brings the dot only 77% of the way to the left
        and right edges. The stretch on top restores the reach, and the “Full
        horizontal reach” flag decides how hard it stretches.
      </Body>
      <ReachDiagram />
      <Body>
        The flag’s halfway setting: the stretch with the least average error
        stops short, while a stretch fitted the other way round (how far the
        estimate moves per unit of eye movement, then inverted) makes the dot go
        as far as your eyes but overshoots on some sessions (up to 108%).
        Halfway between the two reaches 93% on average and at most 103%.
      </Body>

      <Text style={styles.h3}>What it gained</Text>
      <PairedBars
        max={1.9}
        legend={['stretch & shift only', 'adjusted + stretch & shift']}
        caption="Error on the dots not used for calibration, cm, for each of the 9 recordings, each scored with a model fitted without it. Teal: better; yellow: worse. 6 of 9 improve, most on standing and on the first eye-openness session; three get slightly worse. Average 1.33 → 1.26."
        rows={[
          { label: 'lying 1', a: 1.51, b: 1.41 },
          { label: 'chest', a: 0.79, b: 0.82 },
          { label: 'standing', a: 1.36, b: 1.19 },
          { label: 'lying 2', a: 0.85, b: 0.89 },
          { label: 'openness 1', a: 1.74, b: 1.47 },
          { label: 'openness 2', a: 1.68, b: 1.58 },
          { label: 'openness 3', a: 1.76, b: 1.78 },
          { label: 'lying 3', a: 1.03, b: 0.97 },
          { label: 'sitting', a: 1.24, b: 1.26 },
        ]}
      />

      <Text style={styles.h3}>Why it runs at every launch</Text>
      <Body>
        The adjustment and the stretch are saved, and “Use saved” on the
        calibration screen keeps them. But they are fitted to one session’s
        posture and distance. Calibrated in one recording and used in another
        (all 72 pairs of the 9):
      </Body>
      <BarChart
        unit=" cm"
        max={3.2}
        labelWidth={150}
        caption="Average error when a calibration from one session is used in another, against a fresh calibration. A saved calibration is badly off in a new session; a 2-dot re-centre recovers most of it; a fresh 5-dot recovers the rest. The adjusted model does not carry over (1.66 vs 1.67), but fresh it is the best: that is why the 5-dot calibration now runs every launch."
        bars={[
          { label: 'saved, as is', value: 3.05, tone: 'red' },
          { label: 'saved + 2-dot re-centre', value: 1.66, tone: 'yellow' },
          { label: 'fresh 5-dot, stretch only', value: 1.33, tone: 'muted' },
          { label: 'fresh 5-dot, adjusted', value: 1.26, tone: 'green' },
        ]}
      />

      <Text style={styles.h3}>Re-centre (a quicker option)</Text>
      <Body>
        Two dots, above and below the centre (the hollow dots in the picture
        above), timed like the 5-dot calibration: about 3.5 s. From one session
        to the next the estimate mostly shifts, and a shift needs only one or
        two points, while the stretch needs the corners. So the re-centre keeps
        the stretch already learned and measures only the shift, moving every
        saved observation by it so taps keep refining from there. It is a button
        on the Calibration screen for when speed matters more than the last 0.4
        cm.
      </Body>

      <Text style={styles.h3}>Learning from taps (off by default)</Text>
      <Body>
        When you tap something, you are almost always looking at it. With “Learn
        from taps” on, every tap in this app becomes a free calibration point
        for the stretch and shift (not the adjusted weights).
      </Body>
      <TapWindowDiagram />
      <Bullets
        items={[
          'Cautious: the fit is pulled toward “no change”, so one or two taps only move it a little. A tap near the edge counts most for the stretch, because a stretch barely moves the centre.',
          'Forgetful: each new tap keeps 90% of the weight of what came before, so roughly the last 10 taps matter and it follows you when you shift position.',
          'Sceptical: a tap more than 250 points (about 4 cm) from where the gaze currently is gets ignored; you were probably not looking at what you tapped.',
          'Never mirrored: the stretch cannot go below 0.2, so left and right can never swap.',
        ]}
      />
      <Callout>
        On a phone run, 12 taps took the average error from 1.53 cm to 0.98 cm.
      </Callout>

      <Text style={styles.h3}>9-dot calibration (the library’s full one)</Text>
      <Body>
        GazeCalibrationView shows a 3 × 3 grid (10%, 50% and 90% across and
        down) with the same timing per dot. Instead of a stretch and shift, it
        fits a separate model from six signals (the model’s x and y, ARKit’s
        look-at point x and y, head yaw and pitch), each also squared,
        standardised and fitted with ridge regression. It is more flexible, so
        it needs a careful calibration and does not learn from taps. While it is
        set it takes precedence (the “2 personal” row reads “9-dot model”).
      </Body>

      <H2>{ios ? '8' : '7'} · Smoothing</H2>
      <SmoothingDiagram />
      <Body>
        Even a perfect estimate shakes slightly from frame to frame. The library
        uses a One Euro filter: it smooths heavily while the gaze is still and
        lightly while it moves. Its cut-off frequency starts at 1 Hz and rises
        by 0.3 Hz for each screen width per second of movement, so reading a
        word gives a steady dot and a jump across the screen still arrives
        quickly. It resets when your face leaves the camera. On the phone it
        reduced the jitter from 0.15 cm to 0.06 cm.
      </Body>

      <H2>{ios ? '9' : '8'} · Using the gaze</H2>
      <DwellDiagram />
      <Body>
        The teal dot (GazePointer) is drawn at the smoothed point. The Gaze
        buttons screen presses a button when the dot stays on it for 0.8 s, and
        forgives the dot slipping off for up to 0.2 s. Those buttons are large
        on purpose: with an error around 1.3 cm, a target needs to be at least
        that big to hit reliably.
      </Body>

      <H2>What is known, in short</H2>
      <Bullets
        items={[
          'Biggest win: correcting ARKit’s timid eye angles with a fitted model (8.9 cm → 2.1 cm).',
          'The iris model sees the eye itself: 2.06 cm before calibration on recordings it was not fitted to, about 1.26 cm after the 5-dot calibration.',
          'Adjusting the model’s own weights to each session’s 5 dots beats correcting only its final point (1.26 vs 1.33 cm), but only for that session, so it runs every launch.',
          'Eyelids still pull the iris model around: opening your eyes wide or squinting moves the estimate by 1 to 1.6 cm while you look at the same spot. And it needs good light.',
          'Everything was fitted on one person and one iPhone. More people, phones and lighting are what would make it better for everyone.',
          'Distance on the screen depends on how far away you are: 1 cm at 30 cm from your eyes is about 1.9° of visual angle.',
        ]}
      />
      <Note>
        Sources in the repository: ios/RNGazeTracker.mm (camera, gaze model, eye
        crops, the calibration solve), ios/RNGazeIris.mm (iris network),
        src/useGaze.ts (the chain), src/implicitCalibration.ts (stretch and
        shift), src/filter.ts, benchmarks/analysis/iris_calibrate.py (the fit
        and every calibration number here), and benchmarks/README.md.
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
