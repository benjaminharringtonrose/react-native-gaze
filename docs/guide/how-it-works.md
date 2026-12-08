# How it works

react-native-gaze has three layers. A **native tracker** per platform turns camera frames into a feature vector. A **calibration model** in JavaScript maps features to a screen point. A **filter** steadies that point.

<figure class="diagram">
<svg viewBox="0 0 760 170" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" font-size="13">
  <defs>
    <marker id="a" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8b6dff"/></marker>
  </defs>
  <g fill="none" stroke="#8b6dff" stroke-width="1.5">
    <rect x="10" y="40" width="130" height="80" rx="10"/>
    <rect x="190" y="40" width="150" height="80" rx="10"/>
    <rect x="390" y="40" width="150" height="80" rx="10"/>
    <rect x="590" y="40" width="160" height="80" rx="10"/>
    <path d="M140 80 H186" marker-end="url(#a)"/>
    <path d="M340 80 H386" marker-end="url(#a)"/>
    <path d="M540 80 H586" marker-end="url(#a)"/>
  </g>
  <g fill="currentColor" text-anchor="middle">
    <text x="75" y="75" font-weight="600">Front camera</text>
    <text x="75" y="95" opacity=".7">30–60 fps</text>
    <text x="265" y="70" font-weight="600">Native tracker</text>
    <text x="265" y="90" opacity=".7">ARKit · MediaPipe</text>
    <text x="265" y="108" opacity=".7">→ features, estimate</text>
    <text x="465" y="70" font-weight="600">Calibration</text>
    <text x="465" y="90" opacity=".7">ridge regression</text>
    <text x="465" y="108" opacity=".7">(JS)</text>
    <text x="670" y="70" font-weight="600">One Euro filter</text>
    <text x="670" y="90" opacity=".7">→ point (dp)</text>
    <text x="670" y="108" opacity=".7">(JS)</text>
  </g>
  <text x="380" y="155" text-anchor="middle" font-size="12" fill="currentColor" opacity=".6">Native code runs on background threads; only small numeric samples cross into JavaScript.</text>
</svg>
<figcaption>From camera frames to a point on the screen.</figcaption>
</figure>

## iOS: ARKit geometry

ARKit's face tracking, which runs on the TrueDepth camera, gives each frame:

- the face's position and orientation (`ARFaceAnchor.transform`)
- each eye's position (`leftEyeTransform`, `rightEyeTransform`)
- each eye's direction (the same transforms' z axes) and `lookAtPoint`
- 52 blend shapes, including `eyeLookUp/Down/In/Out` and `eyeSquint/Wide` for each eye

ARKit's own eye directions are not accurate enough on their own. In recorded sessions they reported the eye's rotation in the head at only a half to a third of the true angle, with a vertical offset that follows head pitch. The old projection of `lookAtPoint` was off by about 9 cm.

So the tracker uses a small **head + eye model**. For each eye, in the camera's portrait view space (camera at the origin, **the screen in the plane z = 0**), it computes the gaze angles (yaw, pitch) as a linear function of:

- the head's yaw and pitch
- ARKit's eye-in-head yaw and pitch
- that eye's `eyeLookUp`, `eyeLookDown`, `eyeLookIn`, `eyeLookOut`, `eyeSquint`, `eyeWide` and `eyeBlink` blend shapes (blink capped at 0.6, so a real blink doesn't move the point)

It then casts a ray from each eye at those angles, intersects it with the screen plane, and averages the two hits:

<figure class="diagram">
<svg viewBox="0 0 520 220" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" font-size="13">
  <defs>
    <marker id="b" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#2fd4c3"/></marker>
  </defs>
  <rect x="380" y="20" width="18" height="180" rx="4" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/>
  <circle cx="389" cy="30" r="4" fill="#8b6dff"/>
  <text x="404" y="34" fill="currentColor" opacity=".8">camera (origin)</text>
  <text x="404" y="120" fill="currentColor" opacity=".8">screen, z = 0</text>
  <ellipse cx="90" cy="110" rx="46" ry="60" fill="none" stroke="currentColor" stroke-width="2" opacity=".7"/>
  <circle cx="108" cy="95" r="5" fill="currentColor"/>
  <path d="M108 95 L380 140" stroke="#2fd4c3" stroke-width="2" stroke-dasharray="6 4" marker-end="url(#b)"/>
  <circle cx="389" cy="141" r="6" fill="#ff3b30"/>
  <text x="404" y="160" fill="#ff3b30">hit point</text>
  <text x="150" y="88" fill="currentColor" opacity=".8">gaze ray</text>
  <text x="40" y="190" fill="currentColor" opacity=".8">eyes, z &lt; 0</text>
</svg>
<figcaption>Each eye's gaze ray is intersected with the plane of the screen.</figcaption>
</figure>

```text
(yaw, pitch) = W · [1, head yaw, head pitch, eye yaw, eye pitch, 6 blend shapes]
d = (tan yaw, tan pitch / cos yaw, 1)
hit = eye − eye.z · d          (meters, relative to the camera)
point = mean of the two eyes' hits
```

The 12 × 2 coefficients per eye (`W`) were fitted to recorded sessions in which the user looked at known targets, by `benchmarks/analysis/fit_gaze.py`. The model was then refitted by `benchmarks/analysis/fit_lids.py --refit` on sessions where each target is held with relaxed, wide and narrowed eyes, pulled toward the first fit: otherwise the model reads wide eyes as looking up and narrowed eyes as looking down, because the eyelids naturally follow vertical gaze. The model was fitted to one person so far.

The hit point is converted from meters to points using the screen density: about 163 points per inch on 2× screens and about 153 on 3× screens. The TrueDepth camera's position at the top center of the display is accounted for. The result is normalized to the screen.

This gives a **usable estimate without calibration**: 1.5–2 cm on an iPhone 17 in on-device tests. [Implicit calibration](/api/implicit-calibration) or the calibration screen can correct what's left for each user. The feature vector is `[estimateX, estimateY, lookAt.x, lookAt.y, yaw, pitch]`.

## Android: landmarks and features

Android phones have no depth camera, so the Android tracker relies on **image landmarks** and **calibration**:

1. **CameraX** delivers front-camera frames at about 640×480 to a background thread, keeping only the latest frame.
2. Each frame is **rotated upright and mirrored**, so landmarks are in the user's own left/right, like a selfie preview.
3. **MediaPipe Face Landmarker** (in live-stream mode) returns 478 landmarks, including 10 iris points, plus 52 blend shapes and a 4×4 head transform.
4. For each eye, the tracker measures where the iris center sits **between the eye corners** (along the eye) and **between the lids** (across it), relative to the eye's width.

The feature vector is:

| Feature | Meaning |
|---|---|
| `u` | Mean horizontal iris position in the eyes, centered |
| `v` | Mean vertical iris position, in eye widths |
| `yaw`, `pitch` | Head rotation, from the facial transformation matrix |
| `noseX`, `noseY` | Face position in the frame |
| `scale` | Eye width relative to the frame width: a proxy for distance |

Without depth, there's no reliable geometric screen estimate. The uncalibrated point is a rough linear guess, and calibration is required.

## Calibration: ridge regression

During calibration, each sample pairs a **feature vector** with the **target** the user was looking at. The model:

1. **Expands** each feature *f* to *[f, f²]* (the `'quadratic'` degree). Eye rotation isn't linear in screen position near the edges.
2. **Standardizes** each column to zero mean and unit variance, so features in radians and in pixels are comparable.
3. **Solves ridge regression** separately for *x* and *y*:

   *w = (ZᵀZ + λI)⁻¹ Zᵀ(t − t̄)*, with *λ = regularization × n*.

   The intercept is the mean target, because the columns are centered, and it isn't penalized. The system is solved with a Cholesky factorization.

Fitting about 300 samples takes a few milliseconds on the JS thread. Predicting is a single dot product per axis.

## Smoothing: the One Euro filter

Raw gaze jitters. A plain low-pass filter steadies it but adds lag, so the point trails behind quick eye movements. The [One Euro filter](https://gery.casiez.net/1euro/) (Casiez, Roussel & Vogel, CHI 2012) adapts its cutoff to speed:

*cutoff = minCutoff + β · |speed|*

When the gaze is still, the cutoff is low and jitter is removed. When the eyes move quickly, the cutoff rises and the point follows without lag. The filter resets after gaps of more than 500 ms, such as when the face was lost, so the point doesn't drift in from where it was.

## Threads

| Work | Where |
|---|---|
| ARKit session, ray projection (iOS) | Private serial dispatch queue |
| CameraX analysis, bitmap rotation (Android) | Single-thread executor |
| MediaPipe inference (Android) | MediaPipe's own thread |
| Events to JS | TurboModule event emitter (`onGazeSample`) |
| Calibration, filtering | JS thread |
