# AIR / DRAW — AI Draw-to-Life

Draw a shape in the air with your fingertip. The app recognizes what you drew
and brings it to life on screen:

- ✈️ **Airplane** → flies across the screen with a contrail
- ❤️ **Heart** → pulses like a heartbeat, releasing particles
- ☀️ **Sun** → ignites with rotating, glowing rays
- ⭐ **Star** → explodes into particles, then reforms
- ⭕ **Circle** → settles into a perfect glowing ring

Everything runs client-side in the browser. No video frame is ever uploaded
anywhere — hand tracking happens locally via MediaPipe.

## How it works

1. **Hand tracking** — [MediaPipe Hands](https://developers.google.com/mediapipe)
   (loaded from a CDN) tracks 21 landmarks on your hand from the webcam feed,
   every frame, fully in-browser.
2. **Pinch-to-draw** — pinching your thumb and index finger together is the
   "pen down" gesture. While pinched, the index fingertip's position is
   recorded as a stroke. Releasing the pinch is "pen up."
3. **Shape recognition** — the captured stroke is classified with a compact
   implementation of the **$1 Unistroke Recognizer** (Wobbrock, Wilson & Li):
   the stroke is resampled to a fixed point count, rotated to a canonical
   angle, scaled and translated into a unit square, then compared against
   template outlines for airplane / heart / sun / star / circle using a
   golden-section search over rotation angle. No model download or training
   step is required — it's deterministic geometry, so it works instantly and
   offline once the page is loaded.
4. **Bring-to-life animations** — once a shape is recognized above a
   confidence threshold, a dedicated canvas particle/animation routine for
   that shape plays at the spot you drew it (`js/shapes.js`).

## Project structure

```
air-draw/
├── index.html          HUD layout, camera + canvas elements
├── css/
│   └── style.css       Sci-fi HUD visual design
├── js/
│   ├── recognizer.js   $1 Unistroke recognizer + shape templates
│   ├── shapes.js        Per-shape "bring to life" animations
│   └── main.js          Camera setup, MediaPipe wiring, gesture logic
└── README.md
```

## Running it

Browsers only grant camera access (`getUserMedia`) on **secure contexts**:
`https://` or `localhost`. Opening `index.html` directly via `file://` will
not work in most browsers.

**Simplest option** — serve the folder locally:

```bash
cd air-draw
python3 -m http.server 8080
# then open http://localhost:8080 in Chrome or Edge
```

or with Node:

```bash
npx serve .
```

Then open the printed local URL, click **ENABLE CAMERA**, and grant
permission.

**Deploying** — any static host works (GitHub Pages, Netlify, Vercel, etc.)
since this is pure HTML/CSS/JS with two CDN script tags for MediaPipe. Static
hosts serve over HTTPS by default, so no extra config is needed.

## Requirements

- A modern desktop browser (Chrome, Edge, or Firefox recommended). Mobile
  browser support for MediaPipe Hands varies by device.
- An internet connection on first load, to fetch the MediaPipe scripts and
  the Google Fonts. After that, tracking itself runs fully offline/on-device.
- A webcam with reasonable lighting — hand tracking accuracy drops in very
  dark rooms or with a hand far from camera.

## Tuning recognition

- **Pinch sensitivity**: `pinchDist < 0.55` in `js/main.js` (`onResults`) —
  lower this if pinch triggers too easily, raise it if it's hard to trigger.
- **Match confidence threshold**: `score < 0.62` in `js/recognizer.js`
  (`recognizeStroke`) — raise for stricter matching, lower to be more
  forgiving of rough strokes.
- **Add a new shape**: add a template outline function in `recognizer.js`
  (see `heartPts`, `starPts`, etc.), push a `new Template(name, points)`
  into `TEMPLATES`, add a `DISPLAY_META` entry, and add a matching
  `class YourShapeFX` + `builders` entry in `shapes.js`.

## Notes on the recognizer

This uses geometric template matching, not a trained classifier — it's the
right tool for a small, fixed vocabulary of shapes because it needs zero
training data, runs in under a millisecond per stroke, and is fully
explainable/tunable. If you want to scale to dozens of free-form shapes,
swap `recognizer.js` for a trained sequence classifier (e.g. a small
RNN/transformer over the resampled points) — the rest of the app
(`main.js` gesture capture, `shapes.js` animation) doesn't need to change.
