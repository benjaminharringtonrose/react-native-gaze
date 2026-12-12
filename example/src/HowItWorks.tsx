// "How it works": everything between the front camera and the teal dot, as
// the library and this example do it today. Each chapter opens with a short
// summary and its diagram (diagrams.tsx); "The full detail" under it holds
// the complete explanation. The numbers quoted come from
// benchmarks/analysis (iris_calibrate.py, eye_net_*.py, motion_error.py,
// eye_model.py), benchmarks/notes, benchmarks/README.md and the constants in
// ios/RNGazeTracker.mm, ios/RNGazeIris.mm and src/. Keep them in step.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type ScrollView,
} from 'react-native';
import { GazePressable } from 'react-native-gaze';
import { brandGradient, mono, radius, themedStyles, useColors } from './theme';
import {
  AnglesDiagram,
  BarChart,
  CalibrationLayersDiagram,
  CodeFlowDiagram,
  CurveDiagram,
  DotTimelineDiagram,
  DwellDiagram,
  EyeCropDiagram,
  EyeNetDiagram,
  FiveDotsDiagram,
  FrameRateDiagram,
  IrisOffsetDiagram,
  PenaltyDiagram,
  PipelineDiagram,
  ReachDiagram,
  ResidualDiagram,
  SideViewDiagram,
  SmoothingDiagram,
  StretchShiftDiagram,
  Table,
  TimidArkitDiagram,
  TrainingStagesDiagram,
  TwoEyesDiagram,
  WeightsDiagram,
} from './diagrams';
import { eyeNetworkLabel } from './eyeNetwork';
import { Body, Callout, Note, Page } from './ui';

type Props = {
  /** Shows the title and a Back link (when not inside the app's frame). */
  onClose?: () => void;
};

type ChapterInfo = { key: string; title: string; icon: string };

const CHAPTERS: ChapterInfo[] = [
  { key: 'face', title: 'Seeing your face', icon: '📷' },
  { key: 'space', title: 'One coordinate system', icon: '📐' },
  { key: 'arkit', title: 'Why ARKit alone isn’t enough', icon: '🤏' },
  { key: 'crop', title: 'Cutting out the eyes', icon: '✂️' },
  { key: 'iris', title: 'Finding the iris', icon: '🎯' },
  { key: 'net', title: 'The eye network', icon: '🧠' },
  { key: 'model', title: 'The gaze model', icon: '🧮' },
  { key: 'screen', title: 'From angles to the screen', icon: '📱' },
  { key: 'calibration', title: 'Calibration, on its way out', icon: '🎚️' },
  { key: 'smoothing', title: 'Smoothing', icon: '〰️' },
  { key: 'use', title: 'Using the gaze', icon: '👆' },
  { key: 'accuracy', title: 'How accurate is it?', icon: '📏' },
  { key: 'privacy', title: 'Your privacy', icon: '🔒' },
  { key: 'code', title: 'Where it lives in the code', icon: '🗂️' },
];

// "Open every detail" for the whole page: a version bump re-syncs each
// section to `open`.
const DetailsState = createContext({ open: false, version: 0 });

export function HowItWorks({ onClose }: Props) {
  const styles = useStyles();
  const ios = Platform.OS === 'ios';
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef<Record<string, number>>({});
  const [all, setAll] = useState({ open: false, version: 0 });

  const jump = (key: string) => {
    const y = offsets.current[key];
    if (y !== undefined)
      scroll.current?.scrollTo({ y: y - 12, animated: true });
  };
  const visible = ios
    ? CHAPTERS
    : CHAPTERS.filter((c) => !['crop', 'iris', 'net', 'code'].includes(c.key));
  const chapter = (key: string) => ({
    number: numberOf(visible, key),
    info: CHAPTERS.find((c) => c.key === key)!,
    onLayout: (y: number) => {
      offsets.current[key] = y;
    },
  });

  return (
    <DetailsState.Provider value={all}>
      <Page
        title={onClose ? 'How it works' : undefined}
        onClose={onClose}
        scrollRef={scroll}
      >
        <Hero />

        <View style={styles.stats}>
          <Stat value="≈1.4 cm" label="typical error, no calibration" />
          <Stat value="30 / s" label="gaze points a second" />
          <Stat value="0 s" label="of setup" />
          <Stat value="0" label="pictures leaving the phone" />
        </View>

        <View style={styles.section}>
          <Text style={styles.kicker}>THE BIG PICTURE</Text>
          <Text style={styles.lede}>
            About 30 times a second the app runs the same chain, from the camera
            to the teal dot. Every box is a chapter below.
          </Text>
          <PipelineDiagram />
        </View>

        <View style={styles.section}>
          <View style={styles.tocHeader}>
            <Text style={styles.kicker}>CHAPTERS</Text>
            <GazePressable
              onPress={() =>
                setAll((a) => ({ open: !a.open, version: a.version + 1 }))
              }
              hitSlop={8}
            >
              <Text style={styles.link}>
                {all.open ? 'Close every detail' : 'Open every detail'}
              </Text>
            </GazePressable>
          </View>
          <View style={styles.toc}>
            {visible.map((c, i) => (
              <GazePressable
                key={c.key}
                onPress={() => jump(c.key)}
                style={({ pressed }) => [
                  styles.tocRow,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.tocNumber}>{i + 1}</Text>
                <Text style={styles.tocIcon}>{c.icon}</Text>
                <Text style={styles.tocTitle}>{c.title}</Text>
                <Text style={styles.tocArrow}>›</Text>
              </GazePressable>
            ))}
          </View>
        </View>

        {/* 1 */}
        <Chapter
          {...chapter('face')}
          short={
            ios
              ? 'Apple’s ARKit and the Face ID camera turn every frame into a 3D face: where your head is, which way it points, where each eyeball sits, and 52 measurements of your expression.'
              : 'The front camera and Google’s MediaPipe find 478 points on your face, including each eye’s outline and iris.'
          }
        >
          {ios ? (
            <>
              <FrameRateDiagram />
              <Details>
                <Body>
                  The library runs an ARKit face-tracking session
                  (ARFaceTrackingConfiguration). For every camera frame ARKit
                  hands back a face anchor, all of it computed by Apple:
                </Body>
                <Bullets
                  items={[
                    'A 3D mesh of your face, fitted to the TrueDepth camera’s depth image.',
                    'The face’s position and rotation in space.',
                    'A position and rotation for each eyeball (ARKit’s guess at which way each eye is turned).',
                    'A “look-at” point: where ARKit thinks the two eyes converge.',
                    '52 blendshapes, each 0 to 1: how far each eyelid is closed, how much each eye looks up, down, in or out, how raised the brows are, and so on.',
                  ]}
                />
                <Body>
                  The library does not run its own face detector on iPhone. It
                  also uses ARKit’s camera picture itself: the black-and-white
                  (luma) image, 1440 × 1080 pixels, which is where the eye crops
                  in chapter {numberOf(visible, 'crop')} come from.
                </Body>
                <Body>
                  Frames arrive at the camera’s rate, often 60 a second. The
                  library processes at most 30 a second by default
                  (maxFrameRate) and skips the rest, which halves the work
                  without making the dot feel slower: your eyes don’t settle
                  faster than that. In the default “efficient” mode it asks
                  ARKit for the slowest camera format that still delivers 30, at
                  the same resolution, to save battery; “responsive” mode keeps
                  ARKit’s default for the lowest delay.
                </Body>
                <Fact label="Camera picture" value="1440 × 1080, grey" />
                <Fact label="Processed" value="up to 30 frames / s" />
                <Fact label="Blendshapes used" value="6 per eye + brows" />
              </Details>
            </>
          ) : (
            <Details>
              <Body>
                On Android the library uses the front camera (CameraX) and
                Google’s MediaPipe Face Landmarker. It finds 478 points on the
                face, including the outline of each eye and the centre of each
                iris, plus the head’s rotation. Android phones have no depth
                camera, so the gaze model there is a rough one and calibration
                matters more. The rest of this page describes iPhone in detail;
                smoothing and the dot work the same on both.
              </Body>
            </Details>
          )}
        </Chapter>

        {/* 2 */}
        <Chapter
          {...chapter('space')}
          short="Everything is converted into one 3D space measured in metres, with the camera at the centre and the screen as a flat sheet hanging below it."
        >
          <SideViewDiagram />
          <Details>
            <Body>
              “View space”: x points to your right as you look at the screen, y
              points up, and z points out of the screen toward your face. The
              screen is the flat plane z = 0, and your eyes are about 0.3 m away
              along z. From ARKit’s face anchor the library takes, in view
              space:
            </Body>
            <Bullets
              items={[
                'The centre of each eyeball: a 3D point.',
                'The direction each eye is turned, according to ARKit: a 3D arrow.',
                'The direction the face points: the face’s own forward axis.',
                'Six blendshapes per eye (look up, look down, look in toward the nose, look out, squint, wide), plus how far the inner brows are raised.',
              ]}
            />
            <Body>
              A direction is described by two angles, like a compass and a tilt:
              yaw (turning left and right) and pitch (tilting up and down), both
              measured from straight at the screen.
            </Body>
            <AnglesDiagram />
            <Code>
              {'yaw   = atan2(d.x, d.z)\npitch = atan2(d.y, √(d.x² + d.z²))'}
            </Code>
            <Body>
              Head yaw and pitch come from the face’s forward direction. ARKit’s
              eye yaw and pitch are the eye’s direction minus the head’s, so
              they describe how far the eye is turned inside the head.
            </Body>
          </Details>
        </Chapter>

        {/* 3 */}
        <Chapter
          {...chapter('arkit')}
          short="ARKit’s own eye directions miss by about 9 cm: they turn only a third to a half as far as your eyes really do. The rest of this page is about fixing that."
        >
          <TimidArkitDiagram />
          <Details>
            <Body>
              The obvious approach is to follow ARKit’s eye directions to the
              screen. That is what the very first version did, and on an iPhone
              17 it was off by 8.9 cm on average, about 16° of visual angle:
              most of the screen’s height.
            </Body>
            <Body>
              Recordings showed why. ARKit reports each eye’s rotation at only
              about a third to a half of the real angle, with an offset that
              changes when you tilt your head. Its eye angles come from its face
              model, not from finding the pupil in the picture, so they are
              smooth and stable but too timid.
            </Body>
            <Body>
              The good news was in the kind of error: almost all of it was a
              consistent bias (8.9 cm), and very little was noise (the dot
              jittered by only 0.06 cm). A consistent error can be learned and
              removed. Learning it from ARKit’s signals alone took the error
              from 8.9 cm to 2.1 cm. To do better, the tracker had to look at
              the eye itself: the next three chapters.
            </Body>
          </Details>
        </Chapter>

        {ios ? (
          <>
            {/* 4 */}
            <Chapter
              {...chapter('crop')}
              short="Each eye is cut out of the camera picture as a small square that is glued to your face, so the eye stays still and upright in it however you hold your head."
            >
              <EyeCropDiagram />
              <Details>
                <Steps
                  items={[
                    'Place the square. It is 36 mm on a side, centred 10 mm in front of the eyeball’s centre (about where the iris sits), and it lies in the plane of your face: it turns when you tilt your head and narrows when you turn it.',
                    'Project its corners into the camera picture. ARKit knows where your face is and how the camera projects, so three points of the square (its centre and two edges) give a straight-line mapping (an affine transform) from square pixels to camera pixels.',
                    'Sample it. The square is read from the camera’s grey (luma) image at 144 × 144 pixels with bilinear interpolation: 0.25 mm per pixel. At 30 cm a camera pixel covers about 0.26 mm, so one crop pixel is about one camera pixel and no detail is thrown away. The iris is about 47 pixels across.',
                    'Check it. If any part of the square falls outside the camera picture (your face half out of view), the frame is marked, and the tracker uses the ARKit-only model for that frame rather than guess from half an eye.',
                  ]}
                />
                <Body>
                  Because the square follows the face, the only thing that moves
                  inside it is the eye: when you look left, the iris moves left
                  in the square; when you turn your head, nothing in the square
                  moves at all. That is what makes the next two steps possible.
                </Body>
                <Fact label="Square on the face" value="36 × 36 mm" />
                <Fact label="Pixels" value="144 × 144 (0.25 mm each)" />
                <Fact label="In front of the eyeball centre" value="10 mm" />
              </Details>
            </Chapter>

            {/* 5 */}
            <Chapter
              {...chapter('iris')}
              short="A small network from Google finds the centre of the iris in each square, to within a fraction of a millimetre."
            >
              <IrisOffsetDiagram />
              <Details>
                <Steps
                  items={[
                    'Prepare the picture. The 144-pixel square is padded on every side (by repeating its edge pixels) to 274 pixels, so the eye takes up the share of the picture the network was trained on. The left eye is flipped left-to-right, because the network expects a right eye. The result is shrunk to 64 × 64 by averaging, and the grey value is copied into red, green and blue, scaled 0–1.',
                    'Run the network: Google MediaPipe’s iris_landmark (Apache 2.0), converted to Apple’s Core ML so it runs on the phone’s Neural Engine. It returns 5 iris points: the centre and 4 on the edge. The library uses the centre.',
                    'Map it back: scaled to the 274-pixel picture, un-flipped for the left eye, the padding removed, and converted to millimetres from the middle of the square, x to the right and y down.',
                  ]}
                />
                <Body>
                  The phone’s version was checked against a research version on
                  a Mac: over 6 recorded sessions (more than 11,000 frames) they
                  found the same iris centres to within 0.19 mm, less than one
                  pixel. A reading outside the range seen in the recordings is
                  clamped to it, so one bad detection can’t fling the dot to a
                  corner.
                </Body>
                <Text style={styles.h3}>
                  What was tried to read the iris better
                </Text>
                <Body>
                  One network pixel covers about 1.1 mm of your face, so it
                  looked like the network’s detail was the limit. Each idea was
                  scored on all recordings, after calibration:
                </Body>
                <BarChart
                  unit=" cm"
                  max={1.8}
                  labelWidth={140}
                  caption="Tighter framings (smaller canvas = eye bigger in the network’s picture), error after a 5-dot calibration, 8 recordings. The standard framing (274) is best: with the eye bigger, the network’s answers wobble more from frame to frame (0.07 mm at 274, 0.18 mm at 96)."
                  bars={[
                    { label: '274 px (standard)', value: 1.36, tone: 'teal' },
                    { label: '220 px', value: 1.46, tone: 'muted' },
                    { label: '180 px', value: 1.38, tone: 'muted' },
                    {
                      label: '144 px (no padding)',
                      value: 1.39,
                      tone: 'muted',
                    },
                    { label: '120 px', value: 1.48, tone: 'muted' },
                    { label: '96 px', value: 1.73, tone: 'red' },
                  ]}
                />
                <Table
                  rows={[
                    ['Also tried', 'Result'],
                    [
                      'Iris measured from the eye corners',
                      'worse (1.54 vs 1.26)',
                    ],
                    ['Average of all 5 iris points', 'no change'],
                    ['Average over 16 sub-pixel shifts', '−0.03 cm'],
                    ['Apple Vision’s pupils instead', 'same, 2.5× shakier'],
                    ['Averaging two framings', '−0.04 cm for 2× work'],
                  ]}
                />
                <Body>
                  None moved the error by more than about 0.05 cm. The iris
                  point alone tops out around 1.2 cm after calibration; the big
                  step after that came from a network that reads the whole eye.
                </Body>
              </Details>
            </Chapter>

            {/* 6 */}
            <Chapter
              {...chapter('net')}
              short="A second, home-grown network looks at each whole eye image (iris, lids, corners, reflections) and says directly which way that eye is looking. It is the biggest single reason the dot is accurate."
            >
              <EyeNetDiagram />
              <Details>
                <Body>
                  Where the iris finder gives one point, the eye network reads
                  the entire 144-pixel square and answers with two angles: the
                  eye’s yaw and pitch in the head’s own frame (degrees, along
                  ARKit’s face axes). It sees things a single point can’t: how
                  the lids sit, where the iris is relative to both corners, how
                  the white of the eye is shaped.
                </Body>
                <Text style={styles.h3}>Inside it</Text>
                <Steps
                  items={[
                    'Both eye squares go in together (left, right; not mirrored). Inside the model each is shrunk to 64 × 64 and its brightness evened out: the picture’s average is subtracted and it is divided by its spread, so a dim room and a bright one look alike to the network.',
                    'A tower of 8 convolution layers (3 × 3 filters, each followed by batch normalisation and ReLU) looks for patterns. Every other layer halves the picture, 64 → 32 → 16 → 8 → 4 pixels, while the number of patterns grows from 32 to 256. Both eyes go through the same tower.',
                    'The last 4 × 4 × 256 block is averaged into 256 numbers that describe the eye.',
                    'Each eye has its own small head (256 → 128 → 2) that turns those numbers into yaw and pitch.',
                  ]}
                />
                <Fact label="Size" value="1.37 million weights" />
                <Fact label="Runs on" value="Neural Engine (Core ML)" />
                <Fact label="Output" value="yaw, pitch per eye (°)" />
                <Text style={styles.h3}>How it learned</Text>
                <TrainingStagesDiagram />
                <Steps
                  items={[
                    'Stage 1, many people. The network was first trained on eyetrackingdata, a public collection of eye images from phones and tablets: 427,092 frames from 1,075 people holding a phone upright, each labelled with where on the screen they were looking. Every picture was randomly zoomed, turned, shifted, blurred, darkened or brightened, so it learned eyes rather than one camera. This is where it learned what an eye looks like when it looks somewhere.',
                    'Stage 2, this tracker. It was then fine-tuned on the 21 sessions recorded with this library: the same 144-pixel face-fixed squares the phone makes, while looking at 35–45 dots at known places. New heads learned to answer in angles in the head’s frame (the direction from each eye to the dot, in ARKit’s face axes). Every training step also mixed in a batch of eyetrackingdata, so it kept what it learned from 1,075 people instead of memorising one face. Here only light, contrast and blur were varied, never the position: in a face-fixed square, where the iris sits is the answer.',
                    'Stage 3, trusting it the right amount. The gaze model (next chapter) learns how much to rely on the network. If it were fitted on outputs from a network that had already seen those sessions, it would trust the network too much. So for each recording it uses outputs from a network trained without that whole posture group (sitting, lying, standing, moving…): exactly what happens when you use the phone in a situation it never saw.',
                  ]}
                />
                <Text style={styles.h3}>What it bought</Text>
                <BarChart
                  unit=" cm"
                  max={1.4}
                  labelWidth={150}
                  caption="Error after the 5-dot calibration, held out by session (each recording scored by a model that never saw it), 22 recordings."
                  bars={[
                    { label: 'iris point only', value: 1.23, tone: 'muted' },
                    { label: '+ network (stage 1)', value: 0.91, tone: 'teal' },
                    {
                      label: '+ fine-tuned (stage 2)',
                      value: 0.85,
                      tone: 'green',
                    },
                  ]}
                />
                <Body>
                  The network’s outputs go into the gaze model as 5 inputs per
                  eye: yaw and pitch (clamped to the range seen in training and
                  divided by 12), their squares, and their product. If the
                  network can’t run on a frame, that frame uses the ARKit-only
                  model.
                </Body>
              </Details>
            </Chapter>
          </>
        ) : null}

        {/* 7 */}
        <Chapter
          {...chapter('model')}
          short="All the measurements are combined into two angles per eye by a weighted sum: 22 inputs, each multiplied by a weight that was learned from the recordings."
        >
          <WeightsDiagram />
          <Details>
            <Body>For each eye separately:</Body>
            <Code>
              {
                'gaze yaw = w₀\n  + w₁·headYaw   + w₂·headPitch\n  + w₃·irisX     + w₄·irisY\n  + w₅·eyeYaw    + w₆·eyePitch     (ARKit)\n  + w₇·lookUp    + w₈·lookDown\n  + w₉·lookIn    + w₁₀·lookOut\n  + w₁₁·squint   + w₁₂·wide\n  + w₁₃·irisX²   + w₁₄·irisY²  + w₁₅·irisX·irisY\n  + w₁₆·browInnerUp\n  + w₁₇·netYaw   + w₁₈·netPitch\n  + w₁₉·netYaw²  + w₂₀·netPitch² + w₂₁·netYaw·netPitch\n\ngaze pitch = the same 22 inputs, other weights'
              }
            </Code>
            <Body>
              The iris position goes in divided by 12 mm (about the eyeball’s
              radius, which makes it roughly an angle in radians). The squared
              and product terms let the mapping bend, because the eye is a ball:
              the iris moves less and less on the picture as it turns further.
            </Body>
            <CurveDiagram />
            <Body>
              The brow input is there because the brows move with the upper
              lids, and the lids change where the iris appears. So each eye has
              22 weights for yaw and 22 for pitch: 88 numbers for both eyes.
            </Body>
            <Text style={styles.h3}>How the weights were found</Text>
            <Body>
              They were fitted offline (benchmarks/analysis/iris_calibrate.py
              and eye_net_export.py) on the 21 recordings: sitting with the
              phone at the face and at the chest, standing indoors and outside,
              lying down, opening the eyes wide and narrowing them, moving the
              phone, and walking. A ridge regression picked the weights that put
              the gaze closest to the dots: a least-squares fit that is also
              charged a little for every large weight (0.01 × frames × weight²,
              on standardised inputs), which keeps it from leaning hard on any
              one input.
            </Body>
            <Body>
              Inputs that barely changed in the recordings are left out (weight
              zero): a fit can give such an input a huge weight, and that would
              throw the dot off the first time it does change. The weights are
              compiled into the app (kLeftNetModel and kRightNetModel in
              RNGazeTracker.mm).
            </Body>
            <Body>
              The chart shows what the model listens to. Up–down leans mostly on
              head tilt and the eye network’s pitch; left–right on head turn,
              the network’s yaw and ARKit’s eye yaw. The two eyes lean on
              different inputs: many inputs move together (when the iris moves,
              ARKit’s angle, the blendshapes and the network’s answer all move),
              so each eye’s fit settles on whichever combination works for it.
            </Body>
          </Details>
        </Chapter>

        {/* 8 */}
        <Chapter
          {...chapter('screen')}
          short="Each eye’s line of sight is followed from the eyeball until it hits the glass. The two hits are averaged and turned into a spot on the screen."
        >
          <TwoEyesDiagram />
          <Details>
            <Code>
              {
                'direction = (tan yaw, tan pitch / cos yaw, 1)\nt   = −eye.z\nhit = eye.xy + t · direction.xy'
              }
            </Code>
            <Body>
              The average of the two hits is in metres from the camera. It
              becomes a screen position: the camera sits about 18 points above
              the top of the screen area, the screen’s centre is half a screen
              width to its side, and iPhone screens have about 153 points per
              inch (163 on older 2× screens). Divided by the screen size, that
              is the 0–100% position.
            </Body>
            <Body>
              It may run off the screen (from −100% to 200%) rather than being
              pinned to the edge, so the calibration can still pull it back.
              Averaging two eyes also halves much of the noise: each eye’s
              errors are partly independent.
            </Body>
            <Callout>
              Before calibration, on recordings it never saw: about 1.45 cm with
              the eye network. That is the model for everyone. The next chapter
              makes it yours.
            </Callout>
          </Details>
        </Chapter>

        {/* 9 */}
        <Chapter
          {...chapter('calibration')}
          short="Being phased out. The goal is a model accurate enough that nobody calibrates; until then, an optional 5-dot calibration (8.5 s) corrects what the model doesn’t yet get right for you. It nudges the model’s 88 weights, then adds a stretch and shift so the dot reaches the edges."
        >
          <CalibrationLayersDiagram />
          <Details>
            <Body>
              Calibration is a stopgap, and all the work on the model now aims
              to make it unnecessary: networks are judged and shipped on their
              error with no calibration at all. What it corrects is the model’s
              remaining blind spot. A model fitted on recordings is off by a
              consistent amount for someone else, in another posture, or for the
              same person on another day: ARKit places the eyeball slightly
              differently each session, and 1 mm there moves the dot by 3 to 5
              cm. Calibration measures that for you, now, and corrects it.
            </Body>

            <Text style={styles.h3}>Step 1 · The 5 dots</Text>
            <FiveDotsDiagram />
            <DotTimelineDiagram />
            <Body>
              The app opens uncalibrated; the calibration is in the menu, under
              Calibration (legacy). It waits for you to tap Start, so you can
              settle into the position you’ll use. For each dot it waits 0.7 s
              for your eyes to land, then records for 1 s: about 30 frames a
              dot, 150 in all. Two things are recorded at once: in JavaScript,
              the model’s estimate for every frame; in the native tracker, each
              frame’s full set of inputs for both eyes and both eyeball
              positions, labelled with the dot. A dot needs at least 8 frames
              with your face in view to count.
            </Body>

            <Text style={styles.h3}>Step 2 · Adjusting the model to you</Text>
            <Body>
              This runs natively when the last dot is done (solveIrisCalibration
              in RNGazeTracker.mm), for each eye separately:
            </Body>
            <Steps
              items={[
                'The angles that would have been right. Each dot’s place on the glass is known in metres, and ARKit says where your eyeball was; the direction from eyeball to dot is the yaw and pitch that would have hit it.',
                'The gap. The model’s own yaw and pitch for that frame are subtracted. What is left is what the adjustment should explain.',
                'Same units for every input. Each input is standardised (minus its average over the recordings, divided by its typical spread), so a change of 1 means “one typical variation” for every input and one penalty is fair to all of them.',
                'The fit with a penalty: small changes Δ to the 22 weights that close the gaps, paying for every change (below). The constant is free, because an overall shift is what a new session needs most.',
                'Solve: 22 linear equations in 22 unknowns per eye (two right-hand sides, yaw and pitch), by Gaussian elimination, in a fraction of a millisecond. The answer is converted back to the model’s units and added to the weights: 88 small changes, used on every frame from then on.',
                'Safety: with fewer than 30 frames or 3 dots, or any number not finite, it changes nothing and only the stretch and shift are fitted.',
              ]}
            />
            <ResidualDiagram />
            <Code>
              {
                'minimise   Σ (gap − Δ·inputs)²      over the ~150 frames\n         + 2 · frames · Σ Δᵢ²     every input but the constant'
              }
            </Code>
            <PenaltyDiagram />
            <Body>
              Without the penalty, 22 free weights per angle would chase the
              noise in 5 dots and make the model worse everywhere else. With it
              (strength 2, the middle of the best range on the recordings, 1 to
              3), the changes stay small unless the dots clearly ask for them.
            </Body>

            <Text style={styles.h3}>Step 3 · Stretch and shift on top</Text>
            <StretchShiftDiagram />
            <Code>
              {
                'corrected = stretch · (estimate − 50%) + 50% + shift\n(x and y each have their own)'
              }
            </Code>
            <Body>
              The solver works out where each dot now lands with the adjusted
              model (the median over its frames) and hands the 5 pairs to
              JavaScript (src/screenCorrection.ts). They fit, per axis, a
              stretch around the screen centre and a shift, by weighted least
              squares with gentle pulls toward “no stretch, no shift” so 5 dots
              can’t produce something wild.
            </Body>
            <Body>
              Why both layers? Least squares on noisy estimates always pulls
              toward the middle: on its own the adjusted model brings the dot
              only about 77% of the way to the left and right edges. The stretch
              restores the reach; the “Full horizontal reach” flag sets how hard
              (halfway between the least-error stretch, which stops short, and
              the full one, which overshoots on some sessions).
            </Body>
            <ReachDiagram />

            <Text style={styles.h3}>Why a calibration isn’t saved</Text>
            <Body>
              Each launch starts uncalibrated, and a calibration lasts until the
              app closes. One saved from an earlier session fits badly once your
              posture has changed. Even re-centred, it did worse than the app
              now does with no calibration at all: about 1.4 cm on the 58
              recorded sessions, each scored with a model that never saw it. The
              chart is from 9 earlier recordings and an older model, so its
              numbers aren’t directly comparable with that.
            </Body>
            <BarChart
              unit=" cm"
              max={3.2}
              labelWidth={150}
              caption="Average error when a calibration from one session is used in another (all 72 pairs of 9 recordings, iris model), against a fresh one. A saved calibration is badly off in a new session; a 2-dot re-centre recovers most of it; a fresh 5-dot the rest."
              bars={[
                { label: 'saved, as is', value: 3.05, tone: 'red' },
                {
                  label: 'saved + 2-dot re-centre',
                  value: 1.66,
                  tone: 'yellow',
                },
                { label: 'fresh 5-dot', value: 1.26, tone: 'green' },
              ]}
            />
            <Text style={styles.h3}>Re-centre, the quick option</Text>
            <Body>
              Two dots, above and below the centre, about 3.5 s. From one
              session to the next the estimate mostly shifts, and a shift needs
              only a point or two, while the stretch needs the corners. So the
              re-centre keeps the stretch and measures only the shift. Use it
              when you’ve moved since calibrating: the error grows with how far
              your head has turned from the calibration pose (chapter{' '}
              {numberOf(visible, 'accuracy')}).
            </Body>
          </Details>
        </Chapter>

        {/* 10 */}
        <Chapter
          {...chapter('smoothing')}
          short="A filter steadies the dot while your eyes rest and gets out of the way when they jump."
        >
          <SmoothingDiagram />
          <Details>
            <Body>
              Even a perfect estimate shakes slightly from frame to frame. The
              library uses a One Euro filter (src/filter.ts): an exponential
              smoother whose strength depends on speed. Its cut-off frequency is
              1 Hz while the gaze is still and rises by 0.3 Hz for every screen
              width per second of movement, so reading a word gives a steady dot
              and a jump across the screen still arrives quickly.
            </Body>
            <Code>
              {
                'cut-off = 1 Hz + 0.3 · |speed|\nα = 1 / (1 + 1 / (2π · cut-off · Δt))\nsmoothed = smoothed + α · (raw − smoothed)'
              }
            </Code>
            <Body>
              It resets when your face leaves the camera, so the dot doesn’t
              slide in from where it was. On the phone it took the jitter from
              0.15 cm to 0.06 cm on the ARKit model; with the eye network the
              feel test measures about 0.18 cm of wobble while you hold still,
              and the dot settles on a new target in about 0.45 s.
            </Body>
          </Details>
        </Chapter>

        {/* 11 */}
        <Chapter
          {...chapter('use')}
          short="The teal dot is drawn where you look. Look at a button for 0.8 s and it presses itself."
        >
          <DwellDiagram />
          <Details>
            <Body>
              The teal dot (GazePointer) is drawn at the smoothed point. The
              Gaze buttons screen presses a button when the dot stays on it for
              0.8 s, and forgives the dot slipping off for up to 0.2 s, so a
              moment of jitter at the edge doesn’t restart the count. The
              buttons are large on purpose: a target should be at least twice
              the typical error to hit reliably.
            </Body>
          </Details>
        </Chapter>

        {/* 12 */}
        <Chapter
          {...chapter('accuracy')}
          short="About 1.4 cm with no calibration, on recordings the model never saw: a fingertip and a half on the screen. That’s the number the work goes into. Dim light and moving around make it worse."
        >
          <BarChart
            unit=" cm"
            max={9.5}
            labelWidth={150}
            caption="How the error came down, version by version (average distance from the dot you look at). The first two bars are before calibration; the rest after the 5-dot, each on recordings the model never saw."
            bars={[
              { label: 'ARKit’s eye angles', value: 8.9, tone: 'red' },
              { label: 'fitted ARKit model', value: 2.1, tone: 'yellow' },
              { label: '+ iris, calibrated', value: 1.23, tone: 'muted' },
              { label: '+ eye network', value: 0.91, tone: 'teal' },
              { label: '+ fine-tuned (today)', value: 0.85, tone: 'green' },
            ]}
          />
          <Details>
            <Body>
              Distance on the screen depends on how far away you are: at 30 cm,
              1 cm is about 1.9° of visual angle, so 0.85 cm is about 1.6°,
              roughly the width of your thumbnail at arm’s length. The Research
              → Feel test screen measures it on your phone: 13 targets, 2.5 s
              each, scoring the dot you actually see.
            </Body>
            <Text style={styles.h3}>What makes it worse</Text>
            <BarChart
              unit=" cm"
              max={1.6}
              labelWidth={160}
              caption="Error after calibration in different conditions (recordings held out, and feel tests on the phone)."
              bars={[
                {
                  label: 'within 2° of calibration',
                  value: 0.72,
                  tone: 'green',
                },
                {
                  label: 'head 2–5° off calibration',
                  value: 1.17,
                  tone: 'yellow',
                },
                { label: 'head 5–10° off', value: 1.28, tone: 'yellow' },
                { label: 'dim room', value: 1.19, tone: 'yellow' },
                { label: 'moving or walking', value: 1.3, tone: 'red' },
              ]}
            />
            <Bullets
              items={[
                'Drifting from your calibration posture is the biggest everyday cause. Fast movement itself isn’t: within one target, quick and slow moments are equally accurate. What hurts is ending up at a different angle or distance than when you calibrated. A re-centre fixes most of it.',
                'Dim light: the eye images get dark and noisy. In the same posture, a dim room measured 1.19 cm against 0.72 cm in normal light. Light mode helps: the white screen lights your face.',
                'Eyelids: opening your eyes wide or squinting moves the estimate while you look at the same spot (the eye-openness recordings score about 1.1 cm).',
                'Everything was fitted on one person and one iPhone. More people, phones and lighting are what would make it better for everyone.',
              ]}
            />
            <Text style={styles.h3}>Tried, and didn’t help</Text>
            <Table
              rows={[
                ['Idea', 'Result'],
                ['Physical 3D eyeball model', '0.835 vs 0.838 cm'],
                ['Separate stretch above / below centre', '0.843 vs 0.838 cm'],
                ['More recordings of known postures', '0.881 vs 0.881 cm'],
                ['A faster camera', 'motion isn’t the cause'],
              ]}
            />
            <Body>
              The pattern: the way measurements are turned into a screen point
              is already about as good as it gets; what limits accuracy is how
              precisely the eye is measured. New situations for the eye network
              to learn from (other postures, other people) are the most
              promising way forward.
            </Body>
          </Details>
        </Chapter>

        {/* 13 */}
        <Chapter
          {...chapter('privacy')}
          short="No picture ever leaves the phone, and none is kept. Each camera frame is used and thrown away."
        >
          <Details>
            <Body>
              Everything on this page runs on the phone: ARKit, both networks
              (on the Neural Engine), the gaze model, the calibration solve and
              the smoothing. There is no server. The calibration keeps only
              numbers (the weight changes and the stretch and shift), in the
              app’s own settings.
            </Body>
            <Body>
              The one exception is research: the Collect screen can save the
              small eye squares to the app’s own storage when you turn that on,
              so new recordings can improve the model. They stay on the phone
              unless you copy them off.
            </Body>
          </Details>
        </Chapter>

        {/* 14 (iPhone only) */}
        {ios ? (
          <Chapter
            {...chapter('code')}
            short="Four Objective-C++ (.mm) files in ios/ do the native work. RNGazeTracker.mm runs the camera and the gaze model, RNGazeIris.mm runs the two networks, RNGaze.mm connects them to JavaScript, and RNGazeExport.mm saves research recordings."
          >
            <CodeFlowDiagram />
            <Note>
              {`On this phone: ${eyeNetworkLabel() ?? 'no eye network in this build'}. The name comes from the model file itself (written by yarn model:ship), and every Collect recording saves it.`}
            </Note>
            <Table
              rows={[
                ['File', 'What it does for the models'],
                [
                  'RNGazeTracker.mm',
                  'Camera, eye crops, gaze model, calibration',
                ],
                [
                  'RNGazeIris.mm',
                  'Runs both networks; reads the network’s weights',
                ],
                ['RNGaze.mm', 'The bridge between JavaScript and the tracker'],
                [
                  'RNGazeExport.mm',
                  'Saves recordings for training (research only)',
                ],
              ]}
            />
            <Details>
              <Text style={styles.h3}>RNGazeTracker.mm: the pipeline</Text>
              <Body>
                The biggest file, and the one that turns camera frames into gaze
                points. It runs the ARKit session, keeps at most 30 frames a
                second, cuts the two 144 × 144 eye squares out of the camera’s
                grey image (chapter {numberOf(visible, 'crop')}) and hands them
                to RNGazeIris.mm.
              </Body>
              <Body>
                It holds the gaze model of chapter {numberOf(visible, 'model')}:
                it builds each eye’s terms (head angles, iris position,
                blendshapes, and the eye network’s angles when it runs),
                multiplies them by the weights, casts each eye’s ray to the
                screen and averages the two. It also holds the fallback models:
                the one without the eye network (17 terms per eye, its weights
                written into this file) and the ARKit-only one for when the iris
                can’t be found.
              </Body>
              <Body>
                The 5-dot calibration’s solve lives here too: it records the
                terms while you look at each dot, then adjusts the weights with
                a ridge regression that pulls them toward the fitted ones, the
                numbers the app saves. Everything runs on one background queue,
                so a frame never sees half-loaded weights.
              </Body>

              <Text style={styles.h3}>RNGazeIris.mm: the two networks</Text>
              <Body>
                Runs the two Core ML networks from ios/models. RNGazeIrisNet is
                MediaPipe’s iris finder (iris_landmark.mlmodelc): it pads each
                eye square, mirrors the left eye, shrinks it to 64 × 64 and
                returns the iris centre in millimetres (chapter{' '}
                {numberOf(visible, 'iris')}).
              </Body>
              <Body>
                RNGazeEyeNet is the eye network (eye_gaze.mlmodelc, chapter{' '}
                {numberOf(visible, 'net')}): both squares in, each eye’s yaw and
                pitch in the head’s frame out. The gaze model’s weights for the
                network are fitted together with it, so they travel inside the
                model file’s metadata. This file reads and checks them when the
                network loads. A network without valid weights is refused, and
                the gaze model then runs without it. Retraining therefore means
                swapping the model file, with no code changes. Both networks run
                on the Neural Engine, falling back to the CPU, never the GPU.
              </Body>
              <Body>
                It uses only Foundation and Core ML (no camera, no UIKit), so
                the same code can run on a Mac to test the networks against the
                Python versions.
              </Body>

              <Text style={styles.h3}>RNGaze.mm: the bridge</Text>
              <Body>
                The React Native module (a TurboModule). It turns calls from
                JavaScript (start, stop, the calibration’s record, solve and
                restore) into calls on the tracker, and sends each gaze sample
                back as an event. It does no model work itself. The smoothing
                and the stretch-and-shift correction run in JavaScript (src/).
              </Body>

              <Text style={styles.h3}>RNGazeExport.mm: recordings</Text>
              <Body>
                Used only by the Collect screen. It saves a run’s result and its
                eye squares into a folder you choose once (for example in iCloud
                Drive), so the recordings can reach a computer and train the
                next eye network. Apps that use the library don’t need it for
                gaze.
              </Body>
            </Details>
          </Chapter>
        ) : null}

        <Note>
          Sources in the repository: ios/RNGazeTracker.mm (camera, eye crops,
          gaze model, calibration solve), ios/RNGazeIris.mm (iris finder and eye
          network), src/useGaze.ts (the chain), src/screenCorrection.ts (stretch
          and shift), src/filter.ts (smoothing), benchmarks/analysis (every fit
          and number here) and benchmarks/README.md.
        </Note>
      </Page>
    </DetailsState.Provider>
  );
}

function numberOf(list: ChapterInfo[], key: string) {
  return list.findIndex((c) => c.key === key) + 1;
}

function Hero() {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <Text style={styles.heroKicker}>HOW IT WORKS</Text>
      <Text style={styles.heroTitle}>From your eyes to the dot</Text>
      <Text style={styles.heroText}>
        Every step between the front camera and the teal dot: what it does, why
        it’s there, and how well it works. Each chapter starts with the short
        version; open “The full detail” for everything, with the real numbers
        the code uses and the ones measured on a phone.
      </Text>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Chapter({
  number,
  info,
  short,
  onLayout,
  children,
}: {
  number: number;
  info: ChapterInfo;
  short: string;
  onLayout: (y: number) => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View
      style={styles.chapter}
      onLayout={(e) => onLayout(e.nativeEvent.layout.y)}
    >
      <View style={styles.chapterHead}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{number}</Text>
        </View>
        <Text style={styles.chapterTitle}>
          {info.icon} {info.title}
        </Text>
      </View>
      <View style={styles.short}>
        <Text style={styles.shortLabel}>IN SHORT</Text>
        <Text style={styles.shortText}>{short}</Text>
      </View>
      {children}
    </View>
  );
}

/** "The full detail": closed until tapped (or "Open every detail"). */
function Details({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  const all = useContext(DetailsState);
  const [open, setOpen] = useState(all.open);
  useEffect(() => {
    if (all.version > 0) setOpen(all.open);
  }, [all.open, all.version]);
  return (
    <View style={styles.details}>
      <GazePressable
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [
          styles.detailsToggle,
          pressed && styles.pressed,
        ]}
        hitSlop={6}
      >
        <Text style={[styles.detailsToggleText, { color: colors.brand1 }]}>
          {open ? '▾  Hide the detail' : '▸  The full detail'}
        </Text>
      </GazePressable>
      {open ? <View style={styles.detailsBody}>{children}</View> : null}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

function Steps({ items }: { items: string[] }) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {items.map((text, i) => (
        <View key={i} style={styles.item}>
          <View style={styles.stepDot}>
            <Text style={styles.stepNumber}>{i + 1}</Text>
          </View>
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
    hero: {
      borderRadius: radius.md,
      padding: 20,
      gap: 8,
      experimental_backgroundImage: brandGradient,
    },
    heroKicker: {
      color: colors.white,
      opacity: 0.85,
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.5,
    },
    heroTitle: {
      color: colors.white,
      fontSize: 26,
      lineHeight: 31,
      fontWeight: '700',
    },
    heroText: {
      color: colors.white,
      opacity: 0.92,
      fontSize: 14,
      lineHeight: 21,
    },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    stat: {
      flexGrow: 1,
      flexBasis: '45%',
      backgroundColor: colors.bgSoft,
      borderRadius: radius.md,
      paddingVertical: 14,
      paddingHorizontal: 14,
      gap: 2,
    },
    statValue: { color: colors.teal, fontSize: 22, fontWeight: '700' },
    statLabel: { color: colors.text2, fontSize: 12, lineHeight: 16 },
    section: { gap: 10, marginTop: 8 },
    kicker: {
      color: colors.brand1,
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 1.5,
    },
    lede: { color: colors.text1, fontSize: 16, lineHeight: 24 },
    tocHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    link: { color: colors.brand1, fontSize: 13, fontWeight: '600' },
    toc: {
      backgroundColor: colors.bgSoft,
      borderRadius: radius.md,
      overflow: 'hidden',
    },
    tocRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    tocNumber: {
      width: 20,
      color: colors.text3,
      fontSize: 13,
      fontFamily: mono,
      textAlign: 'right',
    },
    tocIcon: { fontSize: 16 },
    tocTitle: { flex: 1, color: colors.text1, fontSize: 15 },
    tocArrow: { color: colors.text3, fontSize: 18 },
    pressed: { opacity: 0.6 },
    chapter: {
      marginTop: 20,
      backgroundColor: colors.bgAlt,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.divider,
      padding: 16,
      gap: 14,
    },
    chapterHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    badge: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      experimental_backgroundImage: brandGradient,
    },
    badgeText: { color: colors.white, fontSize: 15, fontWeight: '700' },
    chapterTitle: {
      flex: 1,
      color: colors.text1,
      fontSize: 19,
      lineHeight: 24,
      fontWeight: '700',
    },
    short: {
      backgroundColor: colors.brandSoft,
      borderRadius: radius.sm,
      borderLeftWidth: 3,
      borderLeftColor: colors.brand1,
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 4,
    },
    shortLabel: {
      color: colors.brand1,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 1.2,
    },
    shortText: { color: colors.text1, fontSize: 16, lineHeight: 24 },
    details: { gap: 12 },
    detailsToggle: {
      alignSelf: 'flex-start',
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.brand1,
    },
    detailsToggleText: { fontSize: 13, fontWeight: '600' },
    detailsBody: { gap: 12 },
    h3: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.brand1,
      marginTop: 8,
    },
    fact: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    factLabel: { flex: 1, color: colors.text2, fontSize: 13 },
    factValue: {
      color: colors.text1,
      fontSize: 13,
      fontFamily: mono,
      textAlign: 'right',
    },
    list: { gap: 10 },
    item: { flexDirection: 'row', gap: 10 },
    stepDot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.brandSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    stepNumber: { color: colors.brand1, fontSize: 12, fontWeight: '700' },
    marker: {
      width: 22,
      textAlign: 'center',
      fontSize: 15,
      lineHeight: 22,
      color: colors.brand1,
      fontWeight: '700',
    },
    itemText: { flex: 1, fontSize: 15, lineHeight: 22, color: colors.text1 },
    code: {
      backgroundColor: colors.bgSoft,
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
