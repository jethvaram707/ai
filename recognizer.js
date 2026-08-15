/**
 * Recognizer.js
 * A compact implementation of the "$1 Unistroke Recognizer" approach
 * (Wobbrock, Wilson & Li — resample / rotate / scale / translate, then
 * best-angle path distance against a template set). This is a template
 * matcher, not a trained neural net: it works well for single, continuous
 * air-drawn strokes and needs no training data or model download, which
 * keeps this whole project runnable offline-from-a-CDN with zero backend.
 */

const NUM_POINTS = 64;
const SQUARE_SIZE = 250;
const ORIGIN = { x: 0, y: 0 };
const DIAGONAL = Math.sqrt(SQUARE_SIZE * SQUARE_SIZE + SQUARE_SIZE * SQUARE_SIZE);
const HALF_DIAGONAL = 0.5 * DIAGONAL;
const ANGLE_RANGE = deg2rad(45);
const ANGLE_PRECISION = deg2rad(2);
const PHI = 0.5 * (-1 + Math.sqrt(5)); // golden ratio

function deg2rad(d) { return (d * Math.PI) / 180; }

function pathLength(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) {
    d += distance(points[i - 1], points[i]);
  }
  return d;
}
function distance(p1, p2) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
}
function centroid(points) {
  let x = 0, y = 0;
  for (const p of points) { x += p.x; y += p.y; }
  return { x: x / points.length, y: y / points.length };
}

function resample(points, n) {
  let I = pathLength(points) / (n - 1);
  if (!isFinite(I) || I <= 0) I = 1;
  let D = 0.0;
  const pts = points.slice();
  const newPoints = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const d = distance(pts[i - 1], pts[i]);
    if (D + d >= I) {
      const qx = pts[i - 1].x + ((I - D) / d) * (pts[i].x - pts[i - 1].x);
      const qy = pts[i - 1].y + ((I - D) / d) * (pts[i].y - pts[i - 1].y);
      const q = { x: qx, y: qy };
      newPoints.push(q);
      pts.splice(i, 0, q);
      D = 0.0;
    } else {
      D += d;
    }
  }
  while (newPoints.length < n) newPoints.push(pts[pts.length - 1]);
  return newPoints;
}

function indicativeAngle(points) {
  const c = centroid(points);
  return Math.atan2(c.y - points[0].y, c.x - points[0].x) * -1;
}
function rotateBy(points, radians) {
  const c = centroid(points);
  const cos = Math.cos(radians), sin = Math.sin(radians);
  return points.map((p) => ({
    x: (p.x - c.x) * cos - (p.y - c.y) * sin + c.x,
    y: (p.x - c.x) * sin + (p.y - c.y) * cos + c.y,
  }));
}
function boundingBox(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
function scaleTo(points, size) {
  const B = boundingBox(points);
  return points.map((p) => ({
    x: p.x * (size / (B.width || 1)),
    y: p.y * (size / (B.height || 1)),
  }));
}
function translateTo(points, pt) {
  const c = centroid(points);
  return points.map((p) => ({ x: p.x + pt.x - c.x, y: p.y + pt.y - c.y }));
}
function pathDistance(pts1, pts2) {
  let d = 0;
  for (let i = 0; i < pts1.length; i++) d += distance(pts1[i], pts2[i]);
  return d / pts1.length;
}
function distanceAtAngle(points, template, radians) {
  const newPoints = rotateBy(points, radians);
  return pathDistance(newPoints, template.points);
}
function distanceAtBestAngle(points, template, a, b, threshold) {
  let x1 = PHI * a + (1 - PHI) * b;
  let f1 = distanceAtAngle(points, template, x1);
  let x2 = (1 - PHI) * a + PHI * b;
  let f2 = distanceAtAngle(points, template, x2);
  while (Math.abs(b - a) > threshold) {
    if (f1 < f2) { b = x2; x2 = x1; f2 = f1; x1 = PHI * a + (1 - PHI) * b; f1 = distanceAtAngle(points, template, x1); }
    else { a = x1; x1 = x2; f1 = f2; x2 = (1 - PHI) * a + PHI * b; f2 = distanceAtAngle(points, template, x2); }
  }
  return Math.min(f1, f2);
}

function normalize(rawPoints) {
  let pts = resample(rawPoints, NUM_POINTS);
  const radians = indicativeAngle(pts);
  pts = rotateBy(pts, -radians);
  pts = scaleTo(pts, SQUARE_SIZE);
  pts = translateTo(pts, ORIGIN);
  return pts;
}

class Template {
  constructor(name, points) {
    this.name = name;
    this.points = normalize(points);
  }
}

/* ---------- Template shapes (unistroke silhouettes) ---------- */
// Each is drawn as one continuous outline that a person can trace
// with a single fingertip stroke in the air.

function circlePts(cx, cy, r, steps = 40) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    pts.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
  }
  return pts;
}

function starPts(cx, cy, rOuter, rInner, points = 5) {
  const pts = [];
  const step = Math.PI / points;
  for (let i = 0; i <= points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = i * step - Math.PI / 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function heartPts(cx, cy, scale, steps = 50) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    pts.push({ x: cx + x * scale, y: cy + y * scale });
  }
  return pts;
}

function sunPts(cx, cy, r, steps = 48) {
  // circle body with 8 ray notches, traced as one outline
  const pts = [];
  const rays = 8;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const spike = 1 + 0.55 * (Math.abs(Math.sin((rays / 2) * t)) > 0.92 ? 1 : 0);
    pts.push({ x: cx + r * spike * Math.cos(t), y: cy + r * spike * Math.sin(t) });
  }
  return pts;
}

function airplanePts() {
  // simple paper-airplane / dart silhouette traced as one outline
  const raw = [
    [0, -60], [14, 20], [55, 45], [55, 55], [8, 42],
    [0, 62], [-8, 42], [-55, 55], [-55, 45], [-14, 20], [0, -60],
  ];
  return raw.map(([x, y]) => ({ x, y }));
}

const TEMPLATES = [
  new Template("circle", circlePts(0, 0, 60)),
  new Template("star", starPts(0, 0, 60, 24)),
  new Template("heart", heartPts(0, 0, 3.2)),
  new Template("sun", sunPts(0, 0, 55)),
  new Template("airplane", airplanePts()),
];

const DISPLAY_META = {
  airplane: { icon: "✈", label: "AIRPLANE" },
  heart: { icon: "❤", label: "HEART" },
  sun: { icon: "☀", label: "SUN" },
  star: { icon: "⭐", label: "STAR" },
  circle: { icon: "○", label: "CIRCLE" },
};

/**
 * Recognize a raw stroke (array of {x,y} in screen space) against the
 * template set. Returns { name, score } where score is 0..1 (1 = perfect).
 * Strokes shorter than a minimal length/point-count are rejected as noise.
 */
function recognizeStroke(rawPoints) {
  if (!rawPoints || rawPoints.length < 10) return null;
  if (pathLength(rawPoints) < 40) return null;

  const points = normalize(rawPoints);
  let best = null;
  let bestDist = Infinity;
  for (const t of TEMPLATES) {
    const d = distanceAtBestAngle(points, t, -ANGLE_RANGE, ANGLE_RANGE, ANGLE_PRECISION);
    if (d < bestDist) { bestDist = d; best = t; }
  }
  const score = Math.max(0, 1 - bestDist / HALF_DIAGONAL);
  if (!best || score < 0.62) return null;
  return { name: best.name, score };
}

window.AirDrawRecognizer = { recognizeStroke, DISPLAY_META };
