<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

// A browser simulation of what the library does with a noisy gaze signal:
// the pointer stands in for the eyes, jitter is added like a real tracker,
// and the same One Euro filter as src/filter.ts steadies it. Looking (hovering)
// at a tile for DWELL_MS selects it.

const DWELL_MS = 900;
const NOISE = 0.035;

class OneEuro {
  private prev: number | null = null;
  private prevD = 0;
  constructor(
    private minCutoff = 1.0,
    private beta = 0.3,
    private dCutoff = 1.0
  ) {}
  private alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  next(v: number, dt: number) {
    if (this.prev === null || dt <= 0) {
      this.prev = v;
      return v;
    }
    const d = (v - this.prev) / dt;
    const ad = this.alpha(this.dCutoff, dt);
    const sd = ad * d + (1 - ad) * this.prevD;
    const a = this.alpha(this.minCutoff + this.beta * Math.abs(sd), dt);
    const out = a * v + (1 - a) * this.prev;
    this.prev = out;
    this.prevD = sd;
    return out;
  }
}

const tiles = ['Messages', 'Camera', 'Music', 'Maps', 'Notes', 'Photos'];

const screen = ref<HTMLElement | null>(null);
const smoothing = ref(true);
const raw = ref({ x: 0.5, y: 0.5 });
const shown = ref({ x: 0.5, y: 0.5 });
const active = ref(false);
const dwellTile = ref<number | null>(null);
const dwellProgress = ref(0);
const selected = ref<string | null>(null);

let target = { x: 0.5, y: 0.5 };
let fx = new OneEuro();
let fy = new OneEuro();
let last = 0;
let dwellStart = 0;
let frame = 0;

function gauss() {
  // Box-Muller; close enough for a demo.
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function onMove(e: PointerEvent) {
  const el = screen.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  target = {
    x: (e.clientX - r.left) / r.width,
    y: (e.clientY - r.top) / r.height,
  };
  active.value = true;
}

function onLeave() {
  active.value = false;
  dwellTile.value = null;
  dwellProgress.value = 0;
}

const tileEls = ref<HTMLElement[]>([]);

function tileAt(p: { x: number; y: number }): number | null {
  const el = screen.value;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const px = r.left + p.x * r.width;
  const py = r.top + p.y * r.height;
  const i = tileEls.value.findIndex((t) => {
    const b = t.getBoundingClientRect();
    return px >= b.left && px <= b.right && py >= b.top && py <= b.bottom;
  });
  return i === -1 ? null : i;
}

function tick(t: number) {
  const dt = last ? (t - last) / 1000 : 0;
  last = t;
  // Real trackers deliver ~30 samples/s; sample at that rate.
  const noisy = {
    x: target.x + gauss() * NOISE,
    y: target.y + gauss() * NOISE,
  };
  raw.value = noisy;
  shown.value = smoothing.value
    ? { x: fx.next(noisy.x, dt), y: fy.next(noisy.y, dt) }
    : noisy;

  if (active.value) {
    const tile = tileAt(shown.value);
    if (tile !== dwellTile.value) {
      dwellTile.value = tile;
      dwellStart = t;
      dwellProgress.value = 0;
    } else if (tile !== null) {
      dwellProgress.value = Math.min(1, (t - dwellStart) / DWELL_MS);
      if (dwellProgress.value >= 1) {
        selected.value = tiles[tile]!;
        dwellStart = t + 600; // brief pause before it can re-trigger
        dwellProgress.value = 0;
      }
    }
  }
  frame = window.setTimeout(() => requestAnimationFrame(tick), 33);
}

function toggleSmoothing() {
  smoothing.value = !smoothing.value;
  fx = new OneEuro();
  fy = new OneEuro();
}

onMounted(() => requestAnimationFrame(tick));
onBeforeUnmount(() => window.clearTimeout(frame));
</script>

<template>
  <div class="demo">
    <div class="phone">
      <div
        ref="screen"
        class="screen"
        @pointermove="onMove"
        @pointerleave="onLeave"
      >
        <div class="header">
          <span class="time">9:41</span>
          <span class="selected">{{
            selected ? `Opened ${selected}` : 'Look at a tile to open it'
          }}</span>
        </div>
        <div class="grid">
          <div
            v-for="(name, i) in tiles"
            :key="name"
            ref="tileEls"
            class="tile"
            :class="{ hot: dwellTile === i }"
          >
            <svg v-if="dwellTile === i" class="ring" viewBox="0 0 36 36">
              <circle
                cx="18"
                cy="18"
                r="15"
                pathLength="1"
                :style="{ strokeDashoffset: 1 - dwellProgress }"
              />
            </svg>
            <span>{{ name }}</span>
          </div>
        </div>
        <div
          v-if="active"
          class="dot raw"
          :style="{ left: raw.x * 100 + '%', top: raw.y * 100 + '%' }"
        />
        <div
          v-if="active"
          class="dot gaze"
          :style="{ left: shown.x * 100 + '%', top: shown.y * 100 + '%' }"
        />
      </div>
    </div>
    <div class="side">
      <p class="label">Interactive simulation</p>
      <p class="hint">
        Move your pointer over the phone: it stands in for your eyes. Noise is
        added like a real tracker's, the
        <a href="/react-native-gaze/api/gaze-filter">One Euro filter</a> steadies
        it, and looking at a tile for {{ DWELL_MS }} ms selects it.
      </p>
      <label class="toggle">
        <input type="checkbox" :checked="smoothing" @change="toggleSmoothing" />
        Smoothing
      </label>
      <p class="legend">
        <span class="swatch raw" /> raw samples
        <span class="swatch gaze" /> what your app sees
      </p>
    </div>
  </div>
</template>

<style scoped>
.demo {
  display: flex;
  gap: 32px;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  margin: 16px 0 8px;
}

.phone {
  width: 240px;
  height: 480px;
  border-radius: 36px;
  padding: 10px;
  background: #111;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
}

.screen {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 28px;
  overflow: hidden;
  background: linear-gradient(160deg, #1d1640, #0c2a2a);
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}

.header {
  height: 18%;
  padding: 14px 16px 0;
  color: #fff;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.time {
  font-size: 12px;
  font-weight: 600;
}

.selected {
  font-size: 13px;
  opacity: 0.85;
}

.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: repeat(3, 1fr);
  gap: 10px;
  height: 78%;
  padding: 0 10px 10px;
}

.tile {
  position: relative;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
}

.tile.hot {
  background: rgba(139, 109, 255, 0.35);
}

.ring {
  position: absolute;
  width: 56px;
  height: 56px;
  transform: rotate(-90deg);
}

.ring circle {
  fill: none;
  stroke: #2fd4c3;
  stroke-width: 3;
  stroke-dasharray: 1;
  stroke-linecap: round;
}

.dot {
  position: absolute;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.dot.raw {
  width: 6px;
  height: 6px;
  background: rgba(255, 255, 255, 0.55);
}

.dot.gaze {
  width: 22px;
  height: 22px;
  background: rgba(255, 59, 48, 0.75);
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.35);
}

.side {
  max-width: 320px;
}

.label {
  font-weight: 600;
  margin: 0 0 4px;
}

.hint {
  font-size: 14px;
  color: var(--vp-c-text-2);
  margin: 0 0 12px;
}

.toggle {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  font-size: 14px;
  cursor: pointer;
}

.legend {
  font-size: 13px;
  color: var(--vp-c-text-2);
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
}

.swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-left: 6px;
}

.swatch.raw {
  background: #999;
}

.swatch.gaze {
  background: rgba(255, 59, 48, 0.85);
}
</style>
