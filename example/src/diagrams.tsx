// Diagrams for the "How it works" screen, drawn with plain Views (no drawing
// library): lines are thin rotated Views, dots are rounded Views. Every
// diagram is sized from its own width, so it fits any phone. The numbers in
// the charts are the measured ones quoted in the text around them.
// Positions and sizes are computed from each figure's width, so styles are
// inline by nature here.
/* eslint-disable react-native/no-inline-styles */
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type DimensionValue } from 'react-native';
import { mono, radius, themedStyles, useColors, type Palette } from './theme';

// ---- Drawing kit ------------------------------------------------------------

/** A figure: a canvas of the given height, its width from the layout. */
export function Figure({
  height,
  caption,
  children,
}: {
  height: number;
  caption?: string;
  children: (w: number, c: Palette) => ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [w, setW] = useState(0);
  return (
    <View style={styles.figure}>
      <View
        style={{ height, width: '100%' }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
      >
        {w > 0 ? children(w, colors) : null}
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

/** A straight line from (x1, y1) to (x2, y2). */
export function Line({
  x1,
  y1,
  x2,
  y2,
  color,
  width = 2,
  dashed = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
  dashed?: boolean;
}) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (x1 + x2) / 2 - len / 2,
        top: (y1 + y2) / 2 - width / 2,
        width: len,
        height: dashed ? 0 : width,
        backgroundColor: dashed ? undefined : color,
        borderTopWidth: dashed ? width : 0,
        borderColor: color,
        borderStyle: dashed ? 'dashed' : 'solid',
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

/** A line with an arrowhead at (x2, y2). */
export function Arrow(props: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
  dashed?: boolean;
}) {
  const { x1, y1, x2, y2, color } = props;
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = 8;
  const back = (da: number) => ({
    x: x2 - head * Math.cos(a + da),
    y: y2 - head * Math.sin(a + da),
  });
  const l = back(0.45);
  const r = back(-0.45);
  return (
    <>
      <Line {...props} />
      <Line x1={x2} y1={y2} x2={l.x} y2={l.y} color={color} width={2} />
      <Line x1={x2} y1={y2} x2={r.x} y2={r.y} color={color} width={2} />
    </>
  );
}

export function Dot({
  x,
  y,
  r = 4,
  color,
  ring,
}: {
  x: number;
  y: number;
  r?: number;
  color: string;
  /** Draw an outline instead of a filled dot. */
  ring?: boolean;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - r,
        top: y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: r,
        backgroundColor: ring ? undefined : color,
        borderWidth: ring ? 2 : 0,
        borderColor: color,
      }}
    />
  );
}

export function Box({
  x,
  y,
  w,
  h,
  fill,
  border,
  r = 6,
  dashed,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  border?: string;
  r?: number;
  dashed?: boolean;
  children?: ReactNode;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        borderRadius: r,
        backgroundColor: fill,
        borderWidth: border ? 1.5 : 0,
        borderColor: border,
        borderStyle: dashed ? 'dashed' : 'solid',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** Text placed at (x, y); `align` says which point of the text that is. */
export function Label({
  x,
  y,
  text,
  color,
  size = 11,
  align = 'left',
  bold,
  width = 160,
  monoFont,
}: {
  x: number;
  y: number;
  text: string;
  color: string;
  size?: number;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  width?: number;
  monoFont?: boolean;
}) {
  const left =
    align === 'left' ? x : align === 'center' ? x - width / 2 : x - width;
  return (
    <Text
      pointerEvents="none"
      style={{
        position: 'absolute',
        left,
        top: y - size * 0.7,
        width,
        textAlign: align,
        fontSize: size,
        lineHeight: size * 1.35,
        color,
        fontWeight: bold ? '600' : '400',
        fontFamily: monoFont ? mono : undefined,
      }}
    >
      {text}
    </Text>
  );
}

// ---- Charts -----------------------------------------------------------------

export type Bar = {
  label: string;
  value: number;
  /** Shown instead of the value. */
  text?: string;
  tone?: 'brand' | 'teal' | 'green' | 'yellow' | 'red' | 'muted';
};

function toneColor(c: Palette, tone: Bar['tone']) {
  switch (tone) {
    case 'teal':
      return c.teal;
    case 'green':
      return c.green;
    case 'yellow':
      return c.yellow;
    case 'red':
      return c.red;
    case 'muted':
      return c.text3;
    default:
      return c.brand1;
  }
}

/** Horizontal bars, one per row, scaled to `max`. */
export function BarChart({
  bars,
  max,
  unit = '',
  caption,
  labelWidth = 120,
}: {
  bars: Bar[];
  max?: number;
  unit?: string;
  caption?: string;
  labelWidth?: number;
}) {
  const top = max ?? Math.max(...bars.map((b) => b.value));
  const row = 26;
  return (
    <Figure height={bars.length * row + 4} caption={caption}>
      {(w, c) => {
        const track = w - labelWidth - 52;
        return bars.map((b, i) => {
          const y = i * row + 2;
          const len = Math.max(2, (b.value / top) * track);
          return (
            <View key={b.label}>
              <Label
                x={labelWidth - 8}
                y={y + 11}
                text={b.label}
                color={c.text2}
                align="right"
                width={labelWidth - 8}
              />
              <Box
                x={labelWidth}
                y={y + 3}
                w={len}
                h={16}
                r={3}
                fill={toneColor(c, b.tone)}
              />
              <Label
                x={labelWidth + len + 6}
                y={y + 11}
                text={b.text ?? `${b.value}${unit}`}
                color={c.text1}
                monoFont
                width={60}
              />
            </View>
          );
        });
      }}
    </Figure>
  );
}

/** Two bars per row (before / after), for per-session comparisons. */
export function PairedBars({
  rows,
  max,
  legend,
  caption,
  labelWidth = 92,
}: {
  rows: { label: string; a: number; b: number }[];
  max: number;
  legend: [string, string];
  caption?: string;
  labelWidth?: number;
}) {
  const row = 30;
  return (
    <Figure height={rows.length * row + 26} caption={caption}>
      {(w, c) => {
        const track = w - labelWidth - 44;
        return (
          <>
            <Box x={labelWidth} y={2} w={10} h={10} r={2} fill={c.text3} />
            <Label x={labelWidth + 14} y={7} text={legend[0]} color={c.text2} />
            <Box
              x={labelWidth + track / 2}
              y={2}
              w={10}
              h={10}
              r={2}
              fill={c.teal}
            />
            <Label
              x={labelWidth + track / 2 + 14}
              y={7}
              text={legend[1]}
              color={c.text2}
            />
            {rows.map((r, i) => {
              const y = 22 + i * row;
              const better = r.b < r.a - 0.005;
              return (
                <View key={r.label}>
                  <Label
                    x={labelWidth - 8}
                    y={y + 12}
                    text={r.label}
                    color={c.text2}
                    align="right"
                    width={labelWidth - 8}
                  />
                  <Box
                    x={labelWidth}
                    y={y + 2}
                    w={(r.a / max) * track}
                    h={10}
                    r={2}
                    fill={c.text3}
                  />
                  <Box
                    x={labelWidth}
                    y={y + 14}
                    w={(r.b / max) * track}
                    h={10}
                    r={2}
                    fill={better ? c.teal : c.yellow}
                  />
                  <Label
                    x={labelWidth + (Math.max(r.a, r.b) / max) * track + 6}
                    y={y + 12}
                    text={`${r.a.toFixed(2)} → ${r.b.toFixed(2)}`}
                    color={c.text1}
                    monoFont
                    size={10}
                    width={90}
                  />
                </View>
              );
            })}
          </>
        );
      }}
    </Figure>
  );
}

// ---- The pipeline -------------------------------------------------------------

const PIPELINE: { title: string; detail: string; tone: Bar['tone'] }[] = [
  {
    title: 'Front camera',
    detail: 'TrueDepth, 30–60 frames a second',
    tone: 'muted',
  },
  {
    title: 'ARKit face',
    detail: 'head pose, eyeballs, 52 blendshapes',
    tone: 'brand',
  },
  {
    title: 'Eye crops',
    detail: '2 × 144 px squares fixed to the face',
    tone: 'brand',
  },
  {
    title: 'Iris finder',
    detail: 'MediaPipe: iris centre in each eye, mm',
    tone: 'brand',
  },
  {
    title: 'Eye network',
    detail: 'reads each eye image: where it looks',
    tone: 'brand',
  },
  {
    title: 'Gaze model',
    detail: '22 inputs × weights → 2 angles per eye',
    tone: 'teal',
  },
  {
    title: 'Screen hit',
    detail: 'follow each eye’s ray to the glass',
    tone: 'teal',
  },
  {
    title: 'Your calibration',
    detail: 'adjusted weights + stretch & shift',
    tone: 'green',
  },
  { title: 'Smoothing', detail: 'One Euro filter', tone: 'yellow' },
  { title: 'The dot', detail: 'drawn, and checked by buttons', tone: 'yellow' },
];

export function PipelineDiagram() {
  const step = 46;
  return (
    <Figure
      height={PIPELINE.length * step}
      caption="Every frame, top to bottom. Purple: measuring. Teal: the model. Green: you. Yellow: display."
    >
      {(w, c) =>
        PIPELINE.map((p, i) => {
          const y = i * step;
          const color = toneColor(c, p.tone);
          return (
            <View key={p.title}>
              <Box x={0} y={y} w={w} h={34} fill={c.bgSoft} border={color}>
                <View style={{ width: '100%', paddingHorizontal: 10 }}>
                  <Text
                    style={{ color: c.text1, fontSize: 13, fontWeight: '600' }}
                  >
                    {i + 1}. {p.title}
                  </Text>
                  <Text style={{ color: c.text2, fontSize: 11 }}>
                    {p.detail}
                  </Text>
                </View>
              </Box>
              {i < PIPELINE.length - 1 ? (
                <Arrow
                  x1={w / 2}
                  y1={y + 35}
                  x2={w / 2}
                  y2={y + step - 1}
                  color={c.text3}
                />
              ) : null}
            </View>
          );
        })
      }
    </Figure>
  );
}

/** 60 camera frames a second, every other one processed (30 fps cap). */
export function FrameRateDiagram() {
  return (
    <Figure
      height={78}
      caption="One sixth of a second of camera frames at 60 fps. Teal frames are processed (the 30 fps cap); grey ones are skipped. Efficient mode asks for a 30 fps camera format instead, so no frames are wasted."
    >
      {(w, c) => {
        const n = 10;
        const gap = w / n;
        return (
          <>
            {Array.from({ length: n }, (_, i) => (
              <Box
                key={i}
                x={i * gap + 4}
                y={10}
                w={gap - 8}
                h={36}
                r={4}
                fill={i % 2 === 0 ? c.teal : c.bgMute}
              />
            ))}
            <Arrow
              x1={4}
              y1={58}
              x2={w - 4}
              y2={58}
              color={c.text3}
              width={1}
            />
            <Label x={4} y={70} text="0 ms" color={c.text3} />
            <Label
              x={w - 4}
              y={70}
              text="167 ms"
              color={c.text3}
              align="right"
            />
          </>
        );
      }}
    </Figure>
  );
}

// ---- Geometry -----------------------------------------------------------------

/** Side view: the phone at the left, the eye at the right, the gaze ray. */
export function SideViewDiagram() {
  return (
    <Figure
      height={220}
      caption="Seen from the side. The camera is the origin; the screen is the plane z = 0 hanging below it. The eye sits about 30 cm out along z. The gaze ray is followed until z = 0: that is where you look."
    >
      {(w, c) => {
        const sx = 46; // the screen's x on the drawing
        const camY = 30;
        const eye = { x: w - 60, y: 70 };
        const hit = { x: sx, y: 150 };
        return (
          <>
            {/* phone */}
            <Box
              x={sx - 7}
              y={camY - 10}
              w={14}
              h={170}
              r={5}
              fill={c.bgMute}
              border={c.border}
            />
            <Dot x={sx} y={camY} r={5} color={c.text1} />
            <Label
              x={sx + 10}
              y={camY + 12}
              text="camera (0, 0, 0)"
              color={c.text2}
            />
            <Label
              x={sx - 12}
              y={110}
              text="screen"
              color={c.text2}
              align="right"
              width={40}
            />
            {/* axes */}
            <Arrow x1={sx} y1={camY} x2={sx} y2={camY - 24} color={c.green} />
            <Label x={sx + 4} y={camY - 24} text="y up" color={c.green} />
            <Arrow x1={sx} y1={camY} x2={sx + 60} y2={camY} color={c.yellow} />
            <Label
              x={sx + 64}
              y={camY + 1}
              text="z toward you"
              color={c.yellow}
            />
            {/* eye */}
            <Box
              x={eye.x - 16}
              y={eye.y - 16}
              w={32}
              h={32}
              r={16}
              fill={c.bgSoft}
              border={c.text2}
            />
            <Dot x={eye.x - 14} y={eye.y + 3} r={5} color={c.brand1} />
            <Label
              x={eye.x}
              y={eye.y + 30}
              text="your eye"
              color={c.text2}
              align="center"
              width={80}
            />
            {/* ray */}
            <Arrow
              x1={eye.x - 16}
              y1={eye.y + 4}
              x2={hit.x + 2}
              y2={hit.y}
              color={c.teal}
            />
            <Dot x={hit.x} y={hit.y} r={6} color={c.teal} />
            <Label
              x={hit.x + 12}
              y={hit.y + 14}
              text="the hit: where you look"
              color={c.teal}
            />
            {/* distance */}
            <Line
              x1={sx}
              y1={200}
              x2={eye.x}
              y2={200}
              color={c.text3}
              width={1}
              dashed
            />
            <Label
              x={(sx + eye.x) / 2}
              y={208}
              text="≈ 30 cm"
              color={c.text3}
              align="center"
              width={80}
            />
          </>
        );
      }}
    </Figure>
  );
}

/** Yaw (seen from above) and pitch (seen from the side). */
export function AnglesDiagram() {
  return (
    <Figure
      height={150}
      caption="Left: yaw, turning left or right, seen from above. Right: pitch, tilting up or down, seen from the side. Both are measured from straight at the screen."
    >
      {(w, c) => {
        const half = w / 2;
        const drawPart = (
          ox: number,
          title: string,
          color: string,
          dir: 1 | -1
        ) => {
          const eye = { x: ox + half / 2, y: 110 };
          const len = 80;
          const a = (25 * Math.PI) / 180;
          return (
            <>
              <Label
                x={eye.x}
                y={12}
                text={title}
                color={color}
                align="center"
                bold
                width={half}
              />
              <Line
                x1={ox + 14}
                y1={24}
                x2={ox + half - 14}
                y2={24}
                color={c.border}
                width={6}
              />
              <Label
                x={ox + half - 14}
                y={36}
                text="screen"
                color={c.text3}
                align="right"
                width={60}
              />
              <Line
                x1={eye.x}
                y1={eye.y}
                x2={eye.x}
                y2={eye.y - len}
                color={c.text3}
                width={1}
                dashed
              />
              <Arrow
                x1={eye.x}
                y1={eye.y}
                x2={eye.x + dir * len * Math.sin(a)}
                y2={eye.y - len * Math.cos(a)}
                color={color}
              />
              <Dot x={eye.x} y={eye.y} r={8} color={c.bgMute} />
              <Dot x={eye.x} y={eye.y} r={3} color={c.text1} />
              <Label
                x={eye.x + dir * 12}
                y={eye.y - 34}
                text="25°"
                color={color}
                align={dir > 0 ? 'left' : 'right'}
                width={40}
              />
            </>
          );
        };
        return (
          <>
            {drawPart(0, 'yaw (from above)', c.brand1, 1)}
            {drawPart(half, 'pitch (from the side)', c.teal, -1)}
          </>
        );
      }}
    </Figure>
  );
}

/** ARKit's eye angle against the real one. */
export function TimidArkitDiagram() {
  return (
    <Figure
      height={120}
      caption="When your eye turns 30° inside your head, ARKit reports roughly 10–15°: a third to a half. The gaze model learns to scale it back up."
    >
      {(w, c) => {
        const eye = { x: 40, y: 100 };
        const len = Math.min(w - 80, 220);
        const ray = (deg: number, color: string, label: string) => {
          const a = (deg * Math.PI) / 180;
          const x = eye.x + len * Math.cos(a);
          const y = eye.y - len * Math.sin(a);
          return (
            <>
              <Arrow x1={eye.x} y1={eye.y} x2={x} y2={y} color={color} />
              <Label x={x + 4} y={y} text={label} color={color} width={120} />
            </>
          );
        };
        return (
          <>
            <Line
              x1={eye.x}
              y1={eye.y}
              x2={eye.x + len}
              y2={eye.y}
              color={c.text3}
              width={1}
              dashed
            />
            <Label
              x={eye.x + len}
              y={eye.y + 10}
              text="straight ahead"
              color={c.text3}
              align="right"
            />
            {ray(30, c.teal, 'real: 30°')}
            {ray(12, c.red, 'ARKit: ~12°')}
            <Dot x={eye.x} y={eye.y} r={9} color={c.bgMute} />
            <Dot x={eye.x} y={eye.y} r={3} color={c.text1} />
          </>
        );
      }}
    </Figure>
  );
}

/** Both eyes' rays meet the screen at slightly different points; average. */
export function TwoEyesDiagram() {
  return (
    <Figure
      height={170}
      caption="Seen from above. Each eye’s ray is followed to the screen on its own. The two hits never quite agree (each eye’s estimate has its own error), so the dot goes halfway between them."
    >
      {(w, c) => {
        const sy = 26;
        const left = { x: w / 2 - 36, y: 140 };
        const right = { x: w / 2 + 36, y: 140 };
        const hl = { x: w / 2 - 10, y: sy };
        const hr = { x: w / 2 + 14, y: sy };
        const mid = { x: (hl.x + hr.x) / 2, y: sy };
        return (
          <>
            <Line
              x1={10}
              y1={sy}
              x2={w - 10}
              y2={sy}
              color={c.border}
              width={6}
            />
            <Label
              x={w - 10}
              y={sy - 14}
              text="screen"
              color={c.text3}
              align="right"
            />
            <Arrow
              x1={left.x}
              y1={left.y}
              x2={hl.x}
              y2={hl.y + 4}
              color={c.brand1}
            />
            <Arrow
              x1={right.x}
              y1={right.y}
              x2={hr.x}
              y2={hr.y + 4}
              color={c.yellow}
            />
            <Dot x={hl.x} y={sy} r={4} color={c.brand1} />
            <Dot x={hr.x} y={sy} r={4} color={c.yellow} />
            <Dot x={mid.x} y={sy} r={7} color={c.teal} ring />
            <Label
              x={mid.x}
              y={sy + 18}
              text="average"
              color={c.teal}
              align="center"
              width={80}
            />
            <Dot x={left.x} y={left.y} r={10} color={c.bgMute} />
            <Dot x={right.x} y={right.y} r={10} color={c.bgMute} />
            <Label
              x={left.x - 14}
              y={left.y}
              text="left eye"
              color={c.brand1}
              align="right"
              width={70}
            />
            <Label
              x={right.x + 14}
              y={right.y}
              text="right eye"
              color={c.yellow}
            />
          </>
        );
      }}
    </Figure>
  );
}

// ---- The iris -----------------------------------------------------------------

/** An eye drawn in a square: almond shape, iris, pupil. */
function EyeSketch({
  x,
  y,
  size,
  irisDx = 0,
  c,
  pixelated,
}: {
  x: number;
  y: number;
  size: number;
  irisDx?: number;
  c: Palette;
  pixelated?: boolean;
}) {
  const ew = size * 0.78;
  const eh = size * 0.38;
  const ir = size * 0.15;
  const cx = x + size / 2 + irisDx;
  const cy = y + size / 2;
  return (
    <>
      <Box x={x} y={y} w={size} h={size} r={2} fill="#9a8f86" />
      <View
        style={{
          position: 'absolute',
          left: x + (size - ew) / 2,
          top: y + (size - eh) / 2,
          width: ew,
          height: eh,
          borderRadius: eh,
          backgroundColor: '#ece8e4',
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: ew / 2 + irisDx - ir,
            top: eh / 2 - ir,
            width: ir * 2,
            height: ir * 2,
            borderRadius: pixelated ? 2 : ir,
            backgroundColor: '#5b4636',
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: ew / 2 + irisDx - ir * 0.45,
            top: eh / 2 - ir * 0.45,
            width: ir * 0.9,
            height: ir * 0.9,
            borderRadius: pixelated ? 1 : ir,
            backgroundColor: '#111',
          }}
        />
      </View>
      {pixelated
        ? Array.from({ length: 7 }, (_, i) => (
            <View key={i}>
              <Line
                x1={x + ((i + 1) * size) / 8}
                y1={y}
                x2={x + ((i + 1) * size) / 8}
                y2={y + size}
                color="rgba(255,255,255,0.35)"
                width={1}
              />
              <Line
                x1={x}
                y1={y + ((i + 1) * size) / 8}
                x2={x + size}
                y2={y + ((i + 1) * size) / 8}
                color="rgba(255,255,255,0.35)"
                width={1}
              />
            </View>
          ))
        : null}
      <Dot x={cx} y={cy} r={2} color={c.teal} />
    </>
  );
}

/** Crop → pad → shrink → network → points. */
export function EyeCropDiagram() {
  return (
    <Figure
      height={200}
      caption="One eye, every frame. (1) A 36 mm square fixed to the face, 144 × 144 pixels (0.25 mm each). (2) Padded to 274 pixels by repeating the edge, so the eye fills the share of the picture the network was trained on. (3) Shrunk to 64 × 64 (each network pixel ≈ 1.1 mm). (4) The network returns 5 iris points; the centre (teal) is converted back to mm."
    >
      {(w, c) => {
        const s1 = Math.min(72, (w - 60) / 4);
        const gap = (w - 4 * s1) / 3;
        const y = 40;
        const xs = [0, 1, 2, 3].map((i) => i * (s1 + gap));
        const titles = ['1 · crop', '2 · pad', '3 · shrink', '4 · iris'];
        return (
          <>
            {titles.map((t, i) => (
              <Label
                key={t}
                x={xs[i]! + s1 / 2}
                y={20}
                text={t}
                color={c.text1}
                bold
                align="center"
                width={s1 + gap}
              />
            ))}
            <EyeSketch x={xs[0]!} y={y} size={s1} c={c} />
            <Label
              x={xs[0]! + s1 / 2}
              y={y + s1 + 14}
              text="144 px · 36 mm"
              color={c.text2}
              align="center"
              width={s1 + 20}
              size={10}
            />
            {/* padded: a bigger grey square with the crop in the middle */}
            <Box x={xs[1]!} y={y} w={s1} h={s1} r={2} fill="#8a8079" />
            <EyeSketch
              x={xs[1]! + s1 * 0.24}
              y={y + s1 * 0.24}
              size={s1 * 0.52}
              c={c}
            />
            <Label
              x={xs[1]! + s1 / 2}
              y={y + s1 + 14}
              text="274 px"
              color={c.text2}
              align="center"
              width={s1 + 20}
              size={10}
            />
            <EyeSketch x={xs[2]!} y={y} size={s1} c={c} pixelated />
            <Label
              x={xs[2]! + s1 / 2}
              y={y + s1 + 14}
              text="64 × 64"
              color={c.text2}
              align="center"
              width={s1 + 20}
              size={10}
            />
            <EyeSketch x={xs[3]!} y={y} size={s1} c={c} />
            {[0, 1, 2, 3].map((k) => {
              const a = (k * Math.PI) / 2;
              return (
                <Dot
                  key={k}
                  x={xs[3]! + s1 / 2 + Math.cos(a) * s1 * 0.15}
                  y={y + s1 / 2 + Math.sin(a) * s1 * 0.15}
                  r={2}
                  color={c.yellow}
                />
              );
            })}
            <Label
              x={xs[3]! + s1 / 2}
              y={y + s1 + 14}
              text="5 points"
              color={c.text2}
              align="center"
              width={s1 + 20}
              size={10}
            />
            {[0, 1, 2].map((i) => (
              <Arrow
                key={i}
                x1={xs[i]! + s1 + 4}
                y1={y + s1 / 2}
                x2={xs[i + 1]! - 4}
                y2={y + s1 / 2}
                color={c.text3}
              />
            ))}
            <Label
              x={xs[3]! + s1 / 2}
              y={y + s1 + 34}
              text="teal = centre"
              color={c.teal}
              align="center"
              width={s1 + 30}
              size={10}
            />
          </>
        );
      }}
    </Figure>
  );
}

/** Iris offsets in the crop as the eye looks left, centre, right. */
export function IrisOffsetDiagram() {
  return (
    <Figure
      height={130}
      caption="The crop is fixed to your face, so when only your eye turns, only the iris moves inside it. Its centre is measured in mm from the middle of the square: x to the right, y down. A few mm of iris movement covers the whole screen."
    >
      {(w, c) => {
        const size = Math.min(80, (w - 40) / 3);
        const gap = (w - 3 * size) / 2;
        const shifts = [-size * 0.16, 0, size * 0.16];
        const labels = [
          'look left: x ≈ −2 mm',
          'centre: 0 mm',
          'look right: x ≈ +2 mm',
        ];
        return shifts.map((d, i) => (
          <View key={i}>
            <EyeSketch
              x={i * (size + gap)}
              y={10}
              size={size}
              irisDx={d}
              c={c}
            />
            <Line
              x1={i * (size + gap) + size / 2}
              y1={10}
              x2={i * (size + gap) + size / 2}
              y2={10 + size}
              color="rgba(255,255,255,0.5)"
              width={1}
              dashed
            />
            <Label
              x={i * (size + gap) + size / 2}
              y={size + 26}
              text={labels[i]!}
              color={c.text2}
              align="center"
              width={size + gap}
              size={10}
            />
          </View>
        ));
      }}
    </Figure>
  );
}

/** Why squared terms: the iris moves less per degree near the edges. */
export function CurveDiagram() {
  return (
    <Figure
      height={180}
      caption="Gaze angle (up) against the iris position seen in the crop (across). A straight line (dashed) is what the plain inputs can express. The eyeball is round, so near the edges the iris moves less in the picture for the same turn: the real relation bends (teal). The squared terms let the model bend with it."
    >
      {(w, c) => {
        const ox = 30;
        const oy = 90;
        const sx = (w - 50) / 2;
        const sy = 70;
        const pts = Array.from({ length: 41 }, (_, i) => {
          const u = -1 + i / 20; // iris position, -1..1
          const g =
            Math.asin(Math.max(-1, Math.min(1, u * 0.93))) / Math.asin(0.93);
          return { x: ox + sx + u * sx, y: oy - g * sy };
        });
        return (
          <>
            <Line
              x1={ox}
              y1={oy}
              x2={w - 10}
              y2={oy}
              color={c.text3}
              width={1}
            />
            <Line
              x1={ox + sx}
              y1={10}
              x2={ox + sx}
              y2={170}
              color={c.text3}
              width={1}
            />
            <Label
              x={w - 10}
              y={oy + 12}
              text="iris x in crop"
              color={c.text3}
              align="right"
            />
            <Label x={ox + sx + 4} y={12} text="gaze yaw" color={c.text3} />
            <Line
              x1={ox}
              y1={oy + sy * 0.8}
              x2={w - 20}
              y2={oy - sy * 0.8}
              color={c.text2}
              width={1.5}
              dashed
            />
            {pts.slice(1).map((p, i) => (
              <Line
                key={i}
                x1={pts[i]!.x}
                y1={pts[i]!.y}
                x2={p.x}
                y2={p.y}
                color={c.teal}
                width={2.5}
              />
            ))}
          </>
        );
      }}
    </Figure>
  );
}

/** What the model listens to: each input's typical effect, in degrees. */
export function WeightsDiagram() {
  // |weight × standard deviation| for the shipped model with the eye network
  // (kLeftNetModel / kRightNetModel and their term scales in
  // ios/RNGazeTracker.mm): how far a typical change in each input turns the
  // gaze, in degrees. Yaw then pitch, left eye then right eye.
  const rows: [string, number, number, number, number][] = [
    ['head yaw', 1.49, 0.55, 1.78, 0.54],
    ['head pitch', 0.84, 4.17, 0.36, 6.06],
    ['eye net: yaw', 1.41, 0.19, 1.18, 0.56],
    ['eye net: pitch', 1.06, 3.49, 0.61, 3.76],
    ['eye net: pitch²', 0.73, 1.5, 1.4, 1.44],
    ['eye net: yaw·pitch', 0.54, 0.72, 0.99, 0.53],
    ['eye net: yaw²', 0.19, 0.08, 0.02, 0.44],
    ['eye yaw (ARKit)', 1.31, 0.7, 1.82, 0.83],
    ['eye pitch (ARKit)', 0.24, 0.82, 0.34, 1.99],
    ['iris x', 1.06, 0.15, 0.7, 0.03],
    ['iris y', 0.16, 1.05, 0.42, 0.27],
    ['iris y²', 0.77, 0.3, 0.17, 0.47],
    ['iris x·y', 0.03, 0.38, 0.36, 0.14],
    ['iris x²', 0.03, 0.19, 0.12, 0.16],
    ['squint', 0.49, 1.25, 0.29, 1.03],
    ['look out', 0.34, 0.79, 0, 0],
    ['look in', 0.08, 0.38, 0.27, 0.87],
    ['look down', 0.2, 0.43, 0.06, 0.82],
    ['look up', 0.47, 0.01, 0.16, 0.11],
    ['brows raised', 0.26, 0.28, 0.14, 0.29],
    ['wide', 0, 0.15, 0.1, 0],
  ];
  const row = 22;
  return (
    <Figure
      height={rows.length * row + 30}
      caption="How far a typical change in each input (one standard deviation over the recordings) turns the gaze, in degrees. Left bar pair: left eye; right pair: right eye. Purple: yaw (left–right). Teal: pitch (up–down). Missing bars are inputs left out because they barely changed in the recordings."
    >
      {(w, c) => {
        const lw = 112;
        const col = (w - lw - 8) / 2;
        const scale = (col - 6) / 6.1;
        return (
          <>
            <Label
              x={lw + col / 2}
              y={8}
              text="left eye"
              color={c.text1}
              bold
              align="center"
              width={col}
            />
            <Label
              x={lw + col + 8 + col / 2}
              y={8}
              text="right eye"
              color={c.text1}
              bold
              align="center"
              width={col}
            />
            {rows.map(([name, ly, lp, ry, rp], i) => {
              const y = 22 + i * row;
              return (
                <View key={name}>
                  <Label
                    x={lw - 6}
                    y={y + 9}
                    text={name}
                    color={c.text2}
                    align="right"
                    width={lw - 6}
                    size={10}
                  />
                  <Box
                    x={lw}
                    y={y + 2}
                    w={Math.max(1, ly * scale)}
                    h={7}
                    r={2}
                    fill={c.brand1}
                  />
                  <Box
                    x={lw}
                    y={y + 10}
                    w={Math.max(1, lp * scale)}
                    h={7}
                    r={2}
                    fill={c.teal}
                  />
                  <Box
                    x={lw + col + 8}
                    y={y + 2}
                    w={Math.max(1, ry * scale)}
                    h={7}
                    r={2}
                    fill={c.brand1}
                  />
                  <Box
                    x={lw + col + 8}
                    y={y + 10}
                    w={Math.max(1, rp * scale)}
                    h={7}
                    r={2}
                    fill={c.teal}
                  />
                </View>
              );
            })}
          </>
        );
      }}
    </Figure>
  );
}

// ---- The eye network ------------------------------------------------------------

/** The eye network's layers: one eye image in, two angles out. */
export function EyeNetDiagram() {
  // [what, picture side in pixels, channels]; each 3×3 convolution is
  // followed by batch normalisation and ReLU; every other one halves the
  // picture (stride 2).
  const layers: [string, number, number][] = [
    ['3×3 conv', 64, 32],
    ['3×3 conv, stride 2', 32, 32],
    ['3×3 conv', 32, 64],
    ['3×3 conv, stride 2', 16, 64],
    ['3×3 conv', 16, 128],
    ['3×3 conv, stride 2', 8, 128],
    ['3×3 conv', 8, 256],
    ['3×3 conv, stride 2', 4, 256],
  ];
  const top = 58;
  const step = 26;
  const height = top + layers.length * step + 118;
  return (
    <Figure
      height={height}
      caption="One eye goes in at the top; two angles come out at the bottom. Each bar is one layer: its width is the size of the picture at that point, its label the number of patterns (channels) it looks for. The picture shrinks from 64 × 64 to 4 × 4 while the patterns grow from 32 to 256; the last 256 numbers describe the eye, and a small head turns them into where it looks. Both eyes share the tower; each has its own head."
    >
      {(w, c) => {
        const maxW = w - 120;
        const colors = [c.brand1, c.brand2, c.brand3, c.teal];
        const y0 = top + layers.length * step;
        return (
          <>
            <Box x={w / 2 - 70} y={0} w={140} h={22} fill={c.bgMute}>
              <Text style={{ color: c.text1, fontSize: 11, fontWeight: '600' }}>
                eye crop · 144 × 144 px
              </Text>
            </Box>
            <Arrow x1={w / 2} y1={23} x2={w / 2} y2={33} color={c.text3} />
            <Box x={w / 2 - 110} y={34} w={220} h={20} fill={c.bgSoft}>
              <Text style={{ color: c.text2, fontSize: 10 }}>
                shrunk to 64 × 64 · brightness evened out
              </Text>
            </Box>
            {layers.map(([what, side, ch], i) => {
              const bw = 30 + (side / 64) * maxW;
              const y = top + i * step;
              const color = colors[Math.min(3, Math.floor(i / 2))]!;
              return (
                <View key={i}>
                  <Box
                    x={w / 2 - bw / 2}
                    y={y}
                    w={bw}
                    h={18}
                    r={4}
                    fill={color}
                  >
                    <Text
                      style={{
                        color: c.white,
                        fontSize: 9.5,
                        fontWeight: '600',
                      }}
                    >
                      {side}×{side} · {ch}
                    </Text>
                  </Box>
                  <Label
                    x={w}
                    y={y + 9}
                    text={what}
                    color={c.text3}
                    size={9}
                    align="right"
                    width={52}
                  />
                </View>
              );
            })}
            <Arrow x1={w / 2} y1={y0} x2={w / 2} y2={y0 + 12} color={c.text3} />
            <Box
              x={w / 2 - 95}
              y={y0 + 13}
              w={190}
              h={22}
              fill={c.bgSoft}
              border={c.teal}
            >
              <Text style={{ color: c.text1, fontSize: 10.5 }}>
                average → 256 numbers per eye
              </Text>
            </Box>
            <Arrow
              x1={w / 2}
              y1={y0 + 36}
              x2={w / 2}
              y2={y0 + 48}
              color={c.text3}
            />
            <Box
              x={w / 2 - 95}
              y={y0 + 49}
              w={190}
              h={22}
              fill={c.bgSoft}
              border={c.teal}
            >
              <Text style={{ color: c.text1, fontSize: 10.5 }}>
                head: 256 → 128 → 2
              </Text>
            </Box>
            <Arrow
              x1={w / 2}
              y1={y0 + 72}
              x2={w / 2}
              y2={y0 + 84}
              color={c.text3}
            />
            <Box
              x={w / 2 - 95}
              y={y0 + 85}
              w={190}
              h={26}
              fill={c.greenSoft}
              border={c.green}
            >
              <Text style={{ color: c.text1, fontSize: 11, fontWeight: '600' }}>
                yaw, pitch of this eye (°)
              </Text>
            </Box>
          </>
        );
      }}
    </Figure>
  );
}

/** How the eye network was taught: many strangers first, then you. */
export function TrainingStagesDiagram() {
  const stages: { title: string; lines: string[]; tone: Bar['tone'] }[] = [
    {
      title: '1 · Learn eyes in general',
      lines: [
        'eyetrackingdata: 427,092 phone frames',
        '1,075 people, phone held upright',
        'answer: where on the phone they looked (cm)',
        'random zoom, turn, blur, noise, light',
      ],
      tone: 'brand',
    },
    {
      title: '2 · Learn this tracker’s eye crops',
      lines: [
        'the 21 recorded sessions (35–45 dots each)',
        'answer: each eye’s yaw & pitch, in the head’s frame',
        'every step also mixes in eyetrackingdata',
        'only light & blur changes: position is the signal',
      ],
      tone: 'teal',
    },
    {
      title: '3 · Fit the gaze model on honest answers',
      lines: [
        'each session’s network outputs come from a network',
        'trained without that posture, so the weights expect',
        'a network meeting a new situation',
      ],
      tone: 'green',
    },
  ];
  const h = 86;
  const gap = 18;
  return (
    <Figure
      height={stages.length * (h + gap) - gap}
      caption="Stage 1 is where the network learns what eyes look like from many people. Stage 2 teaches it this library’s own eye crops and to answer in angles. Stage 3 is about trusting it the right amount."
    >
      {(w, c) =>
        stages.map((st, i) => {
          const y = i * (h + gap);
          const color = toneColor(c, st.tone);
          return (
            <View key={st.title}>
              <Box
                x={0}
                y={y}
                w={w}
                h={h}
                fill={c.bgSoft}
                border={color}
                r={10}
              >
                <View style={{ width: '100%', paddingHorizontal: 12, gap: 2 }}>
                  <Text style={{ color, fontSize: 13, fontWeight: '700' }}>
                    {st.title}
                  </Text>
                  {st.lines.map((l) => (
                    <Text key={l} style={{ color: c.text2, fontSize: 11 }}>
                      {l}
                    </Text>
                  ))}
                </View>
              </Box>
              {i < stages.length - 1 ? (
                <Arrow
                  x1={w / 2}
                  y1={y + h + 1}
                  x2={w / 2}
                  y2={y + h + gap - 1}
                  color={c.text3}
                />
              ) : null}
            </View>
          );
        })
      }
    </Figure>
  );
}

// ---- Calibration --------------------------------------------------------------

/** The layers of correction, bottom (shared) to top (most personal). */
export function CalibrationLayersDiagram() {
  const layers: { title: string; detail: string; tone: Bar['tone'] }[] = [
    {
      title: 'Stretch & shift',
      detail: '4 numbers: how far and where the dot goes',
      tone: 'green',
    },
    {
      title: 'Adjusted weights',
      detail: '88 small changes to the model, this session',
      tone: 'teal',
    },
    {
      title: 'The fitted model',
      detail: '88 weights from 21 recordings, built in',
      tone: 'brand',
    },
  ];
  return (
    <Figure
      height={layers.length * 44 + 4}
      caption="The correction is a stack. The model at the bottom is the same for everyone. Each launch, the 5-dot calibration builds the two layers above it for you and this session."
    >
      {(w, c) =>
        layers.map((l, i) => {
          const inset = (layers.length - 1 - i) * 12;
          const color = toneColor(c, l.tone);
          return (
            <Box
              key={l.title}
              x={inset}
              y={i * 44}
              w={w - inset * 2}
              h={38}
              fill={c.bgSoft}
              border={color}
            >
              <Text style={{ color: c.text1, fontSize: 13, fontWeight: '600' }}>
                {l.title}
              </Text>
              <Text style={{ color: c.text2, fontSize: 11 }}>{l.detail}</Text>
            </Box>
          );
        })
      }
    </Figure>
  );
}

/** The five dots on a phone, in order. */
export function FiveDotsDiagram() {
  return (
    <Figure
      height={230}
      caption="The 5 dots, in the order they appear: the centre, then the corners, 10% in from each edge. The corners pin down the stretch; the centre pins down the shift. The re-centre uses only the two hollow dots."
    >
      {(w, c) => {
        const ph = 210;
        const pw = ph * 0.46;
        const x0 = (w - pw) / 2;
        const y0 = 6;
        const dots = [
          [0.5, 0.5],
          [0.1, 0.1],
          [0.9, 0.1],
          [0.1, 0.9],
          [0.9, 0.9],
        ];
        return (
          <>
            <Box
              x={x0}
              y={y0}
              w={pw}
              h={ph}
              r={16}
              fill={c.bgSoft}
              border={c.border}
            />
            <Box
              x={x0 + pw / 2 - 16}
              y={y0 + 6}
              w={32}
              h={8}
              r={4}
              fill={c.text3}
            />
            {dots.map(([dx, dy], i) => (
              <View key={i}>
                <Dot x={x0 + dx! * pw} y={y0 + dy! * ph} r={9} color={c.teal} />
                <Label
                  x={x0 + dx! * pw}
                  y={y0 + dy! * ph}
                  text={String(i + 1)}
                  color={c.white}
                  bold
                  align="center"
                  width={20}
                  size={10}
                />
              </View>
            ))}
            <Dot
              x={x0 + 0.5 * pw}
              y={y0 + 0.35 * ph}
              r={6}
              color={c.yellow}
              ring
            />
            <Dot
              x={x0 + 0.5 * pw}
              y={y0 + 0.65 * ph}
              r={6}
              color={c.yellow}
              ring
            />
            <Label
              x={x0 + pw + 10}
              y={y0 + 0.35 * ph}
              text="re-centre dots"
              color={c.yellow}
            />
            <Label
              x={x0 - 10}
              y={y0 + 0.1 * ph}
              text="10% in"
              color={c.text3}
              align="right"
              width={60}
            />
          </>
        );
      }}
    </Figure>
  );
}

/** Per dot: settle, then record. */
export function DotTimelineDiagram() {
  return (
    <Figure
      height={92}
      caption="Each dot: 0.7 s for your eyes to land (nothing is kept), then 1 s of recording, about 30 frames. Every recorded frame keeps both eyes’ 17 inputs and eyeball positions, labelled with the dot. 5 dots × 1.7 s ≈ 8.5 s, after you tap Start."
    >
      {(w, c) => {
        const total = 1.7;
        const px = (t: number) => 4 + (t / total) * (w - 8);
        return (
          <>
            <Box
              x={px(0)}
              y={14}
              w={px(0.7) - px(0)}
              h={30}
              r={4}
              fill={c.bgMute}
            >
              <Text style={{ color: c.text2, fontSize: 11 }}>settle 0.7 s</Text>
            </Box>
            <Box
              x={px(0.7) + 2}
              y={14}
              w={px(1.7) - px(0.7) - 2}
              h={30}
              r={4}
              fill={c.brandSoft}
              border={c.teal}
            >
              <Text style={{ color: c.text1, fontSize: 11 }}>record 1 s</Text>
            </Box>
            {Array.from({ length: 30 }, (_, i) => (
              <Line
                key={i}
                x1={px(0.7 + (i + 0.5) / 30)}
                y1={50}
                x2={px(0.7 + (i + 0.5) / 30)}
                y2={60}
                color={c.teal}
                width={1.5}
              />
            ))}
            <Label
              x={px(1.2)}
              y={72}
              text="30 frames kept"
              color={c.teal}
              align="center"
              width={120}
            />
            <Label x={px(0)} y={72} text="dot appears" color={c.text3} />
          </>
        );
      }}
    </Figure>
  );
}

/** For one frame: the angle the model gives vs the angle to the dot. */
export function ResidualDiagram() {
  return (
    <Figure
      height={170}
      caption="For every recorded frame and each eye, the calibration knows two angles: the one the model gives (purple) and the one that would hit the dot (teal), worked out from where ARKit puts your eyeball and where the dot is on the glass. The gap between them, in yaw and in pitch, is what the adjustment tries to close across all ~150 frames."
    >
      {(w, c) => {
        const eye = { x: w - 50, y: 120 };
        const sx = 30;
        const dot = { x: sx, y: 40 };
        const model = { x: sx, y: 78 };
        return (
          <>
            <Box
              x={sx - 8}
              y={8}
              w={12}
              h={150}
              r={4}
              fill={c.bgMute}
              border={c.border}
            />
            <Dot x={dot.x} y={dot.y} r={7} color={c.teal} />
            <Label
              x={dot.x + 12}
              y={dot.y - 12}
              text="the dot"
              color={c.teal}
            />
            <Arrow
              x1={eye.x - 10}
              y1={eye.y - 4}
              x2={dot.x + 8}
              y2={dot.y + 2}
              color={c.teal}
            />
            <Arrow
              x1={eye.x - 10}
              y1={eye.y - 2}
              x2={model.x + 8}
              y2={model.y}
              color={c.brand1}
            />
            <Dot x={model.x} y={model.y} r={5} color={c.brand1} />
            <Label
              x={model.x + 12}
              y={model.y + 12}
              text="where the model says"
              color={c.brand1}
            />
            <Line
              x1={sx - 14}
              y1={dot.y}
              x2={sx - 14}
              y2={model.y}
              color={c.yellow}
              width={2}
            />
            <Label
              x={sx - 18}
              y={(dot.y + model.y) / 2}
              text="gap"
              color={c.yellow}
              align="right"
              width={30}
            />
            <Dot x={eye.x} y={eye.y} r={12} color={c.bgMute} />
            <Dot x={eye.x - 6} y={eye.y - 2} r={4} color={c.text1} />
            <Label
              x={eye.x}
              y={eye.y + 24}
              text="eyeball (ARKit)"
              color={c.text2}
              align="center"
              width={100}
            />
          </>
        );
      }}
    </Figure>
  );
}

/** One weight on a number line: fitted value, the dots' own best, result. */
export function PenaltyDiagram() {
  const rows: { label: string; t: number }[] = [
    { label: 'no penalty', t: 1 },
    { label: 'weak (0.3)', t: 0.8 },
    { label: 'used (2)', t: 0.42 },
    { label: 'strong (10)', t: 0.12 },
  ];
  return (
    <Figure
      height={rows.length * 30 + 44}
      caption="One weight, on a number line. Grey: its value in the fitted model. Yellow: the value that would fit your 5 dots best on its own (with 32 weights per eye and only 5 dots, that value chases noise). The penalty pulls the answer back toward grey; the strength used (2) lands in between. Illustrative positions."
    >
      {(w, c) => {
        const lw = 84;
        const a = lw + 20;
        const b = w - 30;
        return (
          <>
            <Label
              x={a}
              y={10}
              text="fitted"
              color={c.text2}
              align="center"
              width={60}
            />
            <Label
              x={b}
              y={10}
              text="5 dots alone"
              color={c.yellow}
              align="center"
              width={90}
            />
            {rows.map((r, i) => {
              const y = 34 + i * 30;
              const x = a + (b - a) * r.t;
              return (
                <View key={r.label}>
                  <Label
                    x={lw}
                    y={y}
                    text={r.label}
                    color={c.text2}
                    align="right"
                    width={lw}
                    size={10}
                  />
                  <Line
                    x1={a}
                    y1={y}
                    x2={b}
                    y2={y}
                    color={c.border}
                    width={2}
                  />
                  <Dot x={a} y={y} r={6} color={c.text3} />
                  <Dot x={b} y={y} r={6} color={c.yellow} ring />
                  <Line x1={a} y1={y} x2={x} y2={y} color={c.teal} width={3} />
                  <Dot x={x} y={y} r={7} color={c.teal} />
                </View>
              );
            })}
          </>
        );
      }}
    </Figure>
  );
}

/** Before and after the stretch and shift, along x. */
export function StretchShiftDiagram() {
  return (
    <Figure
      height={150}
      caption="Along one axis. Top: where the 5 dots really are. Middle: where the estimates for them land: bunched toward the middle and a little to one side. Bottom: after the stretch (spreading them out around the centre) and the shift (sliding them over), they line up."
    >
      {(w, c) => {
        const x = (u: number) => 14 + u * (w - 28);
        const truth = [0.1, 0.5, 0.9];
        const est = truth.map((u) => 0.5 + (u - 0.5) * 0.72 + 0.06);
        const fixed = truth.map((u) => u + (u - 0.5) * 0.02);
        const row = (
          y: number,
          vals: number[],
          color: string,
          label: string
        ) => (
          <>
            <Line
              x1={x(0)}
              y1={y}
              x2={x(1)}
              y2={y}
              color={c.border}
              width={2}
            />
            {vals.map((v, i) => (
              <Dot key={i} x={x(v)} y={y} r={6} color={color} />
            ))}
            <Label x={x(0)} y={y - 16} text={label} color={color} width={240} />
          </>
        );
        return (
          <>
            {row(26, truth, c.teal, 'the dots')}
            {row(76, est, c.brand1, 'the estimates: too narrow, shifted')}
            {row(126, fixed, c.green, 'after stretch × 1.39 and shift')}
            {truth.map((u, i) => (
              <Line
                key={i}
                x1={x(u)}
                y1={32}
                x2={x(est[i]!)}
                y2={70}
                color={c.text3}
                width={1}
                dashed
              />
            ))}
          </>
        );
      }}
    </Figure>
  );
}

/** How far toward the left and right edges the dot travels. */
export function ReachDiagram() {
  const rows: { label: string; v: number; tone: Bar['tone'] }[] = [
    { label: 'adjusted only', v: 77, tone: 'red' },
    { label: 'balanced stretch', v: 89, tone: 'muted' },
    { label: 'halfway (flag on)', v: 93, tone: 'teal' },
    { label: 'full stretch', v: 96, tone: 'yellow' },
  ];
  return (
    <Figure
      height={rows.length * 34 + 30}
      caption="How far the dot travels toward the left and right edges when you look at them (100% = exactly to the edge), averaged over the recordings, with the adjusted model. The adjustment alone pulls the dot in to 77%, so the stretch on top is needed. The “Full horizontal reach” flag picks halfway: 93%."
    >
      {(w, c) => {
        const lw = 112;
        const track = w - lw - 10;
        return (
          <>
            {rows.map((r, i) => {
              const y = 8 + i * 34;
              const half = (r.v / 100) * (track / 2);
              const mid = lw + track / 2;
              return (
                <View key={r.label}>
                  <Label
                    x={lw - 8}
                    y={y + 10}
                    text={r.label}
                    color={c.text2}
                    align="right"
                    width={lw - 8}
                    size={10}
                  />
                  <Box
                    x={lw}
                    y={y}
                    w={track}
                    h={20}
                    r={4}
                    fill={c.bgSoft}
                    border={c.border}
                  />
                  <Box
                    x={mid - half}
                    y={y + 4}
                    w={half * 2}
                    h={12}
                    r={3}
                    fill={toneColor(c, r.tone)}
                  />
                  <Label
                    x={mid}
                    y={y + 10}
                    text={`${r.v}%`}
                    color={c.white}
                    bold
                    align="center"
                    width={50}
                    size={10}
                  />
                </View>
              );
            })}
            <Label
              x={lw}
              y={rows.length * 34 + 18}
              text="left edge"
              color={c.text3}
            />
            <Label
              x={w - 10}
              y={rows.length * 34 + 18}
              text="right edge"
              color={c.text3}
              align="right"
            />
          </>
        );
      }}
    </Figure>
  );
}

/** Raw jitter and the smoothed path. */
export function SmoothingDiagram() {
  return (
    <Figure
      height={120}
      caption="Grey: raw estimates, frame by frame, while you look at one spot and then jump to another. Teal: after the One Euro filter. While still, it smooths hard (steady dot); when the gaze moves fast, it smooths lightly (no lag on the jump)."
    >
      {(w, c) => {
        const n = 40;
        const pts = Array.from({ length: n }, (_, i) => {
          const target = i < 20 ? 80 : 30;
          const noise = Math.sin(i * 2.7) * 6 + Math.cos(i * 1.3) * 4;
          return {
            x: 10 + (i / (n - 1)) * (w - 20),
            raw: target + noise,
            target,
          };
        });
        let s = pts[0]!.raw;
        const smooth = pts.map((p, i) => {
          const prev = i > 0 ? pts[i - 1]!.raw : p.raw;
          const speed = Math.abs(p.raw - prev);
          const alpha = speed > 20 ? 0.9 : 0.18;
          s = s + alpha * (p.raw - s);
          return s;
        });
        return (
          <>
            {pts.map((p, i) => (
              <Dot key={i} x={p.x} y={p.raw} r={2.5} color={c.text3} />
            ))}
            {pts.slice(1).map((p, i) => (
              <Line
                key={i}
                x1={pts[i]!.x}
                y1={smooth[i]!}
                x2={p.x}
                y2={smooth[i + 1]!}
                color={c.teal}
                width={2.5}
              />
            ))}
          </>
        );
      }}
    </Figure>
  );
}

/** A gaze button filling up over 0.8 s. */
export function DwellDiagram() {
  return (
    <Figure
      height={86}
      caption="A gaze button fills while the dot rests on it and presses at 0.8 s. The dot may slip off for up to 0.2 s without resetting it, which hides jitter at the button’s edge."
    >
      {(w, c) => {
        const bw = (w - 30) / 4;
        const fills = [0, 0.35, 0.7, 1];
        const labels = ['0 s', '0.3 s', '0.55 s', '0.8 s: press'];
        return fills.map((f, i) => (
          <View key={i}>
            <Box
              x={i * (bw + 10)}
              y={10}
              w={bw}
              h={44}
              r={10}
              fill={c.bgSoft}
              border={c.brand1}
            >
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${f * 100}%` as DimensionValue,
                  backgroundColor: c.brandSoft,
                }}
              />
              <Text style={{ color: c.text1, fontSize: 12 }}>Button</Text>
            </Box>
            <Label
              x={i * (bw + 10) + bw / 2}
              y={68}
              text={labels[i]!}
              color={i === 3 ? c.green : c.text2}
              align="center"
              width={bw + 10}
              size={10}
            />
          </View>
        ));
      }}
    </Figure>
  );
}

/** A small framed table of the numbers behind a chart. */
export function Table({ rows }: { rows: string[][] }) {
  const styles = useStyles();
  return (
    <View style={styles.table}>
      {rows.map((r, i) => (
        <View key={i} style={[styles.tr, i === 0 ? styles.th : null]}>
          {r.map((cell, j) => (
            <Text
              key={j}
              style={[
                styles.td,
                j === 0 ? styles.tdFirst : null,
                i === 0 ? styles.thText : null,
              ]}
            >
              {cell}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    figure: {
      backgroundColor: colors.bgAlt,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.divider,
      padding: 12,
      gap: 10,
    },
    caption: { color: colors.text2, fontSize: 12, lineHeight: 17 },
    table: {
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.divider,
      overflow: 'hidden',
    },
    tr: {
      flexDirection: 'row',
      borderTopWidth: 1,
      borderColor: colors.divider,
    },
    th: { borderTopWidth: 0, backgroundColor: colors.bgSoft },
    td: {
      flex: 1,
      paddingVertical: 6,
      paddingHorizontal: 8,
      fontSize: 12,
      color: colors.text1,
      fontFamily: mono,
    },
    tdFirst: { flex: 1.6, fontFamily: undefined, color: colors.text2 },
    thText: { fontWeight: '600', color: colors.text1 },
  })
);

// ---- Where it lives in the code ---------------------------------------------

type CodeStep = {
  file: string;
  title: string;
  tone: Bar['tone'];
  side?: { file: string; title: string; tone: Bar['tone']; dashed?: boolean };
};

const CODE_FLOW: CodeStep[] = [
  { file: 'Apple', title: 'Camera + ARKit face', tone: 'muted' },
  {
    file: 'RNGazeTracker.mm',
    title: 'Cuts the two eye crops',
    tone: 'brand',
    side: {
      file: 'RNGazeExport.mm',
      title: 'Collect: saves crops',
      tone: 'muted',
      dashed: true,
    },
  },
  {
    file: 'RNGazeIris.mm',
    title: 'Iris finder + eye network',
    tone: 'teal',
    side: {
      file: 'ios/models',
      title: 'Core ML files + weights',
      tone: 'teal',
    },
  },
  {
    file: 'RNGazeTracker.mm',
    title: 'Gaze model: terms × weights, rays',
    tone: 'brand',
  },
  { file: 'RNGaze.mm', title: 'Sends each sample to JS', tone: 'yellow' },
  {
    file: 'src/ (JavaScript)',
    title: 'Smoothing, screen point',
    tone: 'green',
  },
  { file: 'Your app', title: 'The teal dot', tone: 'green' },
];

/** How one camera frame flows through the native files to the dot. */
export function CodeFlowDiagram() {
  const step = 56;
  const h = 42;
  return (
    <Figure
      height={CODE_FLOW.length * step - (step - h)}
      caption="One frame, top to bottom, with the file that does each step. Purple: RNGazeTracker.mm. Teal: RNGazeIris.mm and the models it loads. Yellow: the bridge. Green: JavaScript. Dashed: research only."
    >
      {(w, c) => {
        const main = Math.round(w * 0.6);
        const sideX = main + 18;
        const sideW = w - sideX;
        const box = (
          x: number,
          y: number,
          bw: number,
          s: {
            file: string;
            title: string;
            tone: Bar['tone'];
            dashed?: boolean;
          }
        ) => (
          <Box
            x={x}
            y={y}
            w={bw}
            h={h}
            fill={c.bgSoft}
            border={toneColor(c, s.tone)}
            dashed={s.dashed}
          >
            <View style={{ width: '100%', paddingHorizontal: 8 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: toneColor(c, s.tone),
                  fontSize: 10,
                  fontFamily: mono,
                }}
              >
                {s.file}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ color: c.text1, fontSize: 12, fontWeight: '600' }}
              >
                {s.title}
              </Text>
            </View>
          </Box>
        );
        return CODE_FLOW.map((s, i) => {
          const y = i * step;
          return (
            <View key={`${s.file}-${i}`}>
              {box(0, y, main, s)}
              {s.side ? (
                <>
                  {box(sideX, y, sideW, s.side)}
                  <Arrow
                    x1={main + 2}
                    y1={y + h / 2}
                    x2={sideX - 2}
                    y2={y + h / 2}
                    color={c.text3}
                    width={1.5}
                    dashed={s.side.dashed}
                  />
                </>
              ) : null}
              {i < CODE_FLOW.length - 1 ? (
                <Arrow
                  x1={main / 2}
                  y1={y + h + 1}
                  x2={main / 2}
                  y2={y + step - 1}
                  color={c.text3}
                />
              ) : null}
            </View>
          );
        });
      }}
    </Figure>
  );
}
