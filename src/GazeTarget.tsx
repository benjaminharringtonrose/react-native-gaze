/**
 * Gaze targets: buttons the gaze can land on.
 *
 * Wrap the app (or a screen) in `<GazeTargetProvider point={point}>` and each
 * pressable element in `<GazeTarget onSelect={...}>`. The provider then:
 *
 * - **Magnetism.** Instead of the raw gaze point, the target nearest to it
 *   (within `magnetRadius`) has the focus, with a little hysteresis so the
 *   focus doesn't flicker between neighbours. Small, steady errors in the
 *   estimate stop mattering: on recorded sessions with no calibration at all,
 *   buttons 3 cm apart are picked right ~73% of the time, and after a 5-dot
 *   calibration or ~10 taps, ~93% (benchmarks/analysis/magnet_sim.py).
 * - **A subtle highlight** on the focused target (a fade, no outline), and
 *   optionally **dwell**: looking at a target for `dwellMs` presses it.
 * - **Learning from taps.** When the user taps a target, they were almost
 *   certainly looking at it just before. `onTapSample` hands over the
 *   uncorrected estimate from just before the touch and the target's centre:
 *   pass them to `ScreenCorrection.add` and every tap is a free calibration
 *   dot. On recorded sessions ~10 taps match the 5-dot calibration.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type PressableProps,
  type PressableStateCallbackType,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { NormalizedPoint } from './calibration';
import {
  pickTarget,
  tapEstimate,
  type GazeRect,
  type Recent,
} from './targetMath';

export { pickTarget, type GazeRect } from './targetMath';
import type { GazePoint } from './useGaze';

export type GazeTargetState = {
  /** The gaze is on this target (after magnetism). */
  focused: boolean;
  /** Dwell progress, 0..1 (0 when dwell is off). */
  progress: number;
};

export type GazeTapSample = {
  /**
   * The uncorrected estimate (`sample.estimateX/Y`, normalized) just before
   * the touch: the median over the preceding `tapWindowMs`.
   */
  estimate: NormalizedPoint;
  /** The tapped target's centre, normalized to the window. */
  target: NormalizedPoint;
  /**
   * Which axes the centre is a good guess for. A target wider (taller) than
   * a quarter of the window, like a full-width list row, says little about
   * where along it the user looked.
   */
  axes: { x: boolean; y: boolean };
};

export type GazeTargetProviderProps = {
  /** The current gaze point (from `useGaze`). Null: no focus. */
  point: GazePoint | null;
  /** Default true. False: no focus, no dwell, no tap samples. */
  enabled?: boolean;
  /**
   * How far from a target (dp, from its edge) the gaze may be and still
   * focus it. Default 48.
   */
  magnetRadius?: number;
  /** The focused target keeps the focus unless another is this much closer
   * (dp). Default 16. */
  hysteresis?: number;
  /** Press targets by looking at them (each target can override). Default
   * false: looking only highlights. */
  dwell?: boolean;
  /** Look this long to press. Default 800 ms. */
  dwellMs?: number;
  /** A dwell survives the focus leaving for this long. Default 200 ms. */
  graceMs?: number;
  /** Called on every tap of a target, with the gaze just before it. */
  onTapSample?: (sample: GazeTapSample) => void;
  /** Estimates from this long before the touch are used. Default 400 ms. */
  tapWindowMs?: number;
  /** Highlight colour of the focused target. Default a light grey wash. */
  highlightColor?: string;
  /** Colour of the dwell progress bar. Default a darker grey. */
  progressColor?: string;
  children: ReactNode;
};

type Entry = {
  ref: { current: HostInstance | null };
  rect: GazeRect | null;
  options: { dwell?: boolean; onSelect?: () => void; disabled: boolean };
};

const IDLE: GazeTargetState = { focused: false, progress: 0 };

class Registry {
  targets = new Map<number, Entry>();
  states = new Map<number, GazeTargetState>();
  listeners = new Map<number, Set<() => void>>();
  next = 1;
  focus = -1;
  start = 0;
  lastSeen = 0;
  locked = -1;
  recent: Recent[] = [];

  add(entry: Entry): number {
    const id = this.next++;
    this.targets.set(id, entry);
    return id;
  }

  remove(id: number) {
    this.targets.delete(id);
    this.states.delete(id);
    if (this.focus === id) this.focus = -1;
  }

  subscribe(id: number, fn: () => void) {
    let set = this.listeners.get(id);
    if (!set) this.listeners.set(id, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
    };
  }

  get(id: number): GazeTargetState {
    return this.states.get(id) ?? IDLE;
  }

  set(id: number, state: GazeTargetState) {
    const old = this.get(id);
    if (old.focused === state.focused && old.progress === state.progress) {
      return;
    }
    this.states.set(id, state.focused || state.progress ? state : IDLE);
    this.listeners.get(id)?.forEach((fn) => fn());
  }

  measureAll() {
    this.targets.forEach((e) => {
      e.ref.current?.measureInWindow((x, y, width, height) => {
        e.rect = { x, y, width, height };
      });
    });
  }
}

type Ctx = {
  registry: Registry;
  config: Required<
    Pick<
      GazeTargetProviderProps,
      'dwell' | 'tapWindowMs' | 'highlightColor' | 'progressColor'
    >
  > & { onTapSample?: (s: GazeTapSample) => void };
  window: { width: number; height: number };
};

const TargetContext = createContext<Ctx | null>(null);
const GroupContext = createContext(false);

export function GazeTargetProvider({
  point,
  enabled = true,
  magnetRadius = 48,
  hysteresis = 16,
  dwell = false,
  dwellMs = 800,
  graceMs = 200,
  onTapSample,
  tapWindowMs = 400,
  highlightColor = 'rgba(128, 128, 128, 0.16)',
  progressColor = 'rgba(128, 128, 128, 0.6)',
  children,
}: GazeTargetProviderProps) {
  const registry = useMemo(() => new Registry(), []);
  const { width, height } = useWindowDimensions();

  // Targets move (scrolling, animations): measure them a few times a second
  // while there is a gaze to place.
  const active = enabled && point !== null;
  useEffect(() => {
    if (!active) return;
    registry.measureAll();
    const t = setInterval(() => registry.measureAll(), 250);
    return () => clearInterval(t);
  }, [active, registry]);

  useEffect(() => {
    const r = registry;
    const now = Date.now();
    if (point && enabled) {
      r.recent.push({
        t: now,
        x: point.sample.estimateX,
        y: point.sample.estimateY,
      });
      while (r.recent.length && r.recent[0]!.t < now - 2000) r.recent.shift();
    }
    if (!point || !enabled) {
      // No gaze (face out of view): nothing has the focus.
      if (r.focus >= 0) r.set(r.focus, IDLE);
      r.focus = -1;
      r.locked = -1;
      return;
    }

    const ids: number[] = [];
    const rects: (GazeRect | null)[] = [];
    r.targets.forEach((e, id) => {
      const rect = e.rect;
      // Scrolled out of the window (or not measured yet): not a target.
      const onScreen =
        rect &&
        rect.x < width &&
        rect.y < height &&
        rect.x + rect.width > 0 &&
        rect.y + rect.height > 0;
      ids.push(id);
      rects.push(e.options.disabled || !onScreen ? null : rect);
    });
    const picked = pickTarget(
      point,
      rects,
      ids.indexOf(r.focus),
      magnetRadius,
      hysteresis
    );
    const hit = picked >= 0 ? ids[picked]! : -1;

    if (hit !== r.locked) r.locked = -1;
    const prev = r.focus;
    if (hit >= 0) {
      if (hit !== r.focus) {
        r.focus = hit;
        r.start = now;
      }
      r.lastSeen = now;
    } else if (r.focus >= 0 && now - r.lastSeen > graceMs) {
      r.focus = -1;
    }
    if (prev >= 0 && prev !== r.focus) r.set(prev, IDLE);

    if (r.focus >= 0) {
      const e = r.targets.get(r.focus);
      const dwells = (e?.options.dwell ?? dwell) && r.focus !== r.locked;
      const progress = dwells ? Math.min(1, (now - r.start) / dwellMs) : 0;
      if (dwells && progress >= 1) {
        r.locked = r.focus;
        r.set(r.focus, { focused: true, progress: 0 });
        e?.options.onSelect?.();
      } else {
        r.set(r.focus, { focused: hit === r.focus, progress });
      }
    }
  }, [
    point,
    enabled,
    magnetRadius,
    hysteresis,
    dwell,
    dwellMs,
    graceMs,
    registry,
    width,
    height,
  ]);

  const value = useMemo<Ctx>(
    () => ({
      registry,
      config: {
        dwell,
        tapWindowMs,
        highlightColor,
        progressColor,
        onTapSample,
      },
      window: { width, height },
    }),
    [
      registry,
      dwell,
      tapWindowMs,
      highlightColor,
      progressColor,
      onTapSample,
      width,
      height,
    ]
  );
  return (
    <TargetContext.Provider value={value}>{children}</TargetContext.Provider>
  );
}

/**
 * Turns off every `GazeTarget` inside it, e.g. a screen under an open
 * drawer, so the gaze can't focus what is covered.
 */
export function GazeTargetGroup({
  disabled,
  children,
}: {
  disabled: boolean;
  children: ReactNode;
}) {
  const outer = useContext(GroupContext);
  return (
    <GroupContext.Provider value={outer || disabled}>
      {children}
    </GroupContext.Provider>
  );
}

export type GazeTargetProps = {
  /** Called when a dwell completes. Usually the child's `onPress`. */
  onSelect?: () => void;
  /** Override the provider's `dwell` for this target. */
  dwell?: boolean;
  disabled?: boolean;
  /** Show the built-in highlight. Default true. */
  highlight?: boolean;
  /** Corner radius of the highlight. Default 12. */
  radius?: number;
  /** Style of the wrapping view (layout: flex, margins, alignSelf). */
  style?: StyleProp<ViewStyle>;
  children: ReactNode | ((state: GazeTargetState) => ReactNode);
};

/**
 * One element the gaze can land on. Without a `GazeTargetProvider` above it,
 * it just renders its children.
 */
export function GazeTarget({
  onSelect,
  dwell,
  disabled = false,
  highlight = true,
  radius = 12,
  style,
  children,
}: GazeTargetProps) {
  const ctx = useContext(TargetContext);
  const groupDisabled = useContext(GroupContext);
  const ref = useRef<HostInstance>(null);
  const entry = useRef<Entry | null>(null);
  if (!entry.current) {
    entry.current = { ref, rect: null, options: { disabled: false } };
  }
  entry.current.options = {
    dwell,
    onSelect,
    disabled: disabled || groupDisabled,
  };

  const registry = ctx?.registry;
  const [id, setId] = useState(-1);
  useEffect(() => {
    if (!registry) return;
    const i = registry.add(entry.current!);
    setId(i);
    return () => registry.remove(i);
  }, [registry]);

  const subscribe = useCallback(
    (fn: () => void) => registry?.subscribe(id, fn) ?? (() => {}),
    [registry, id]
  );
  const state = useSyncExternalStore(
    subscribe,
    () => registry?.get(id) ?? IDLE,
    () => IDLE
  );

  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, {
      toValue: state.focused ? 1 : 0,
      duration: state.focused ? 300 : 400,
      useNativeDriver: true,
    }).start();
  }, [state.focused, opacity]);

  // A tap: a short touch that barely moved (not a scroll).
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  const onTouchStart = (e: GestureResponderEvent) => {
    touch.current = {
      x: e.nativeEvent.pageX,
      y: e.nativeEvent.pageY,
      t: Date.now(),
    };
  };
  const onTouchEnd = (e: GestureResponderEvent) => {
    const t0 = touch.current;
    touch.current = null;
    const rect = entry.current?.rect;
    const send = ctx?.config.onTapSample;
    if (!t0 || !rect || !send || !registry) return;
    const moved = Math.hypot(
      e.nativeEvent.pageX - t0.x,
      e.nativeEvent.pageY - t0.y
    );
    if (moved > 10 || Date.now() - t0.t > 700) return;
    const estimate = tapEstimate(registry.recent, t0.t, ctx.config.tapWindowMs);
    if (!estimate) return;
    const { width, height } = ctx.window;
    send({
      estimate,
      target: {
        x: (rect.x + rect.width / 2) / width,
        y: (rect.y + rect.height / 2) / height,
      },
      axes: { x: rect.width <= width / 4, y: rect.height <= height / 4 },
    });
  };

  if (!ctx) {
    return (
      <View style={style}>
        {typeof children === 'function' ? children(IDLE) : children}
      </View>
    );
  }
  return (
    <View
      ref={ref}
      collapsable={false}
      style={style}
      onLayout={() => registry?.measureAll()}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {typeof children === 'function' ? children(state) : children}
      {highlight ? (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: radius,
              backgroundColor: ctx.config.highlightColor,
              opacity,
            },
          ]}
        >
          {state.progress > 0 ? (
            <View
              style={[
                styles.progress,
                {
                  width: `${state.progress * 100}%`,
                  borderBottomLeftRadius: radius,
                  backgroundColor: ctx.config.progressColor,
                },
              ]}
            />
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

// Style keys that place a view among its siblings: they go on the
// GazeTarget's wrapper, the rest (looks, padding) on the Pressable inside.
const LAYOUT_KEYS = new Set([
  'position',
  'top',
  'left',
  'right',
  'bottom',
  'start',
  'end',
  'inset',
  'zIndex',
  'alignSelf',
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'width',
  'height',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
  'marginStart',
  'marginEnd',
  'transform',
]);

function splitStyle(style: StyleProp<ViewStyle>) {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    (LAYOUT_KEYS.has(k) ? outer : inner)[k] = v;
  }
  // Fill the wrapper only when it has a height of its own (set, flexed, or
  // pinned top and bottom). With an auto height, growing would stretch the
  // Pressable into whatever room the parent has.
  const sized =
    outer.height !== undefined ||
    outer.flex !== undefined ||
    outer.flexGrow !== undefined ||
    outer.minHeight !== undefined ||
    (outer.top !== undefined && outer.bottom !== undefined);
  if (sized) inner.flexGrow = 1;
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

export type GazePressableProps = PressableProps & {
  /** Press it by looking at it (overrides the provider's `dwell`). */
  dwell?: boolean;
  /** Show the built-in highlight. Default true. */
  highlight?: boolean;
};

/**
 * A `Pressable` that is also a `GazeTarget`: the gaze highlights it and,
 * with dwell on, presses it (calling `onPress` without an event). Layout
 * styles (position, size, margins, flex) apply to the target, the rest to
 * the Pressable.
 */
export function GazePressable({
  style,
  dwell,
  highlight,
  disabled,
  onPress,
  ...rest
}: GazePressableProps) {
  const sample =
    typeof style === 'function'
      ? style({ pressed: false, hovered: false } as PressableStateCallbackType)
      : style;
  const { outer } = splitStyle(sample);
  const radius = StyleSheet.flatten(sample)?.borderRadius;
  return (
    <GazeTarget
      style={outer}
      dwell={dwell}
      highlight={highlight}
      disabled={disabled ?? undefined}
      radius={typeof radius === 'number' ? radius : undefined}
      onSelect={onPress ? () => onPress(undefined as never) : undefined}
    >
      <Pressable
        {...rest}
        disabled={disabled}
        onPress={onPress}
        style={
          typeof style === 'function'
            ? (state) => splitStyle(style(state)).inner
            : splitStyle(style).inner
        }
      />
    </GazeTarget>
  );
}

const styles = StyleSheet.create({
  progress: { position: 'absolute', left: 0, bottom: 0, height: 4 },
});
