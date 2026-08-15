/**
 * shapes.js — canvas particle/animation system that "brings to life"
 * whatever shape the recognizer identified, centered on the spot the
 * user finished drawing.
 */

class ShapeTheater {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.active = null; // current animation object
    this.raf = null;
    this._resize();
    window.addEventListener("resize", () => this._resize());
    this._loop = this._loop.bind(this);
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
  }

  play(name, origin) {
    const builders = {
      airplane: () => new AirplaneFX(origin, this.w, this.h),
      heart: () => new HeartFX(origin),
      sun: () => new SunFX(origin),
      star: () => new StarFX(origin),
      circle: () => new CircleFX(origin),
    };
    const build = builders[name] || builders.circle;
    this.active = build();
    if (!this.raf) this.raf = requestAnimationFrame(this._loop);
  }

  clear() {
    this.active = null;
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  _loop(t) {
    this.ctx.clearRect(0, 0, this.w, this.h);
    if (this.active) {
      const alive = this.active.step(this.ctx, t);
      if (!alive) this.active = null;
    }
    this.raf = requestAnimationFrame(this._loop);
  }
}

/* ---------------- helpers ---------------- */
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOutSine(t) { return -(Math.cos(Math.PI * t) - 1) / 2; }

/* ---------------- ✈ Airplane: flies across the screen ---------------- */
class AirplaneFX {
  constructor(origin, w, h) {
    this.start = performance.now();
    this.duration = 4200;
    this.from = { x: origin.x, y: origin.y };
    this.to = { x: w + 120, y: origin.y - h * 0.28 };
    this.trail = [];
    this.w = w; this.h = h;
  }
  step(ctx, t) {
    const elapsed = performance.now() - this.start;
    const p = Math.min(1, elapsed / this.duration);
    const ep = easeInOutSine(p);
    const x = lerp(this.from.x, this.to.x, ep);
    const y = lerp(this.from.y, this.to.y, ep) + Math.sin(p * Math.PI * 6) * 14;
    const angle = -0.35 + p * 0.15;

    this.trail.push({ x, y, life: 1 });
    if (this.trail.length > 40) this.trail.shift();

    // contrail
    for (const pt of this.trail) {
      pt.life -= 0.025;
      if (pt.life <= 0) continue;
      ctx.beginPath();
      ctx.arc(pt.x - 30, pt.y + 6, 2.2 * pt.life, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(63,224,208,${pt.life * 0.5})`;
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = "rgba(255,107,91,0.8)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#eaeaf0";
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-16, -12);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-16, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    return p < 1 && x < this.w + 100;
  }
}

/* ---------------- ❤ Heart: pulses with rising particles ---------------- */
function heartPoint(t, cx, cy, s) {
  const x = 16 * Math.pow(Math.sin(t), 3);
  const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
  return { x: cx + x * s, y: cy + y * s };
}
class HeartFX {
  constructor(origin) {
    this.cx = origin.x; this.cy = origin.y;
    this.start = performance.now();
    this.duration = 5200;
    this.particles = [];
  }
  step(ctx, t) {
    const elapsed = performance.now() - this.start;
    const p = elapsed / this.duration;
    if (p > 1) return false;

    const beat = Math.sin(elapsed / 260) * 0.06 + Math.sin(elapsed / 700) * 0.03;
    const scale = 5.4 * (1 + beat) * Math.min(1, elapsed / 400);
    const fade = p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1;

    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const pt = heartPoint((i / 60) * Math.PI * 2, this.cx, this.cy, scale);
      if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    ctx.shadowColor = `rgba(255,107,91,${0.9 * fade})`;
    ctx.shadowBlur = 26;
    ctx.fillStyle = `rgba(255,107,91,${0.85 * fade})`;
    ctx.fill();

    if (Math.random() < 0.55) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x: this.cx + Math.cos(a) * scale * 8,
        y: this.cy + Math.sin(a) * scale * 6,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -0.6 - Math.random() * 0.9,
        life: 1, size: 2 + Math.random() * 2.5,
      });
    }
    this.particles.forEach((pt) => {
      pt.x += pt.vx; pt.y += pt.vy; pt.life -= 0.012;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * Math.max(pt.life, 0), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,150,140,${Math.max(pt.life, 0) * fade})`;
      ctx.fill();
    });
    this.particles = this.particles.filter((pt) => pt.life > 0);

    return true;
  }
}

/* ---------------- ☀ Sun: rotating glowing rays ---------------- */
class SunFX {
  constructor(origin) {
    this.cx = origin.x; this.cy = origin.y;
    this.start = performance.now();
    this.duration = 5200;
  }
  step(ctx, t) {
    const elapsed = performance.now() - this.start;
    const p = elapsed / this.duration;
    if (p > 1) return false;
    const fade = p > 0.82 ? 1 - (p - 0.82) / 0.18 : Math.min(1, elapsed / 350);
    const rot = elapsed / 1800;
    const coreR = 34 + Math.sin(elapsed / 400) * 3;

    // glow
    const grad = ctx.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, coreR * 4.2);
    grad.addColorStop(0, `rgba(255,205,90,${0.55 * fade})`);
    grad.addColorStop(1, "rgba(255,205,90,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, coreR * 4.2, 0, Math.PI * 2);
    ctx.fill();

    // rays
    const rays = 12;
    for (let i = 0; i < rays; i++) {
      const a = rot + (i / rays) * Math.PI * 2;
      const len = coreR * 1.9 + Math.sin(elapsed / 300 + i) * 6;
      ctx.save();
      ctx.translate(this.cx, this.cy);
      ctx.rotate(a);
      const rg = ctx.createLinearGradient(coreR, 0, coreR + len, 0);
      rg.addColorStop(0, `rgba(255,205,90,${0.9 * fade})`);
      rg.addColorStop(1, `rgba(255,205,90,0)`);
      ctx.strokeStyle = rg;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(coreR, 0);
      ctx.lineTo(coreR + len, 0);
      ctx.stroke();
      ctx.restore();
    }

    // core
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, coreR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,225,140,${fade})`;
    ctx.shadowColor = "rgba(255,205,90,0.9)";
    ctx.shadowBlur = 30;
    ctx.fill();

    return true;
  }
}

/* ---------------- ⭐ Star: explodes into particles, reforms ---------------- */
function starOutline(cx, cy, rOuter, rInner, points = 5) {
  const pts = [];
  const step = Math.PI / points;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = i * step - Math.PI / 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}
class StarFX {
  constructor(origin) {
    this.cx = origin.x; this.cy = origin.y;
    this.start = performance.now();
    this.explodeEnd = 900;
    this.reformEnd = 2600;
    this.holdEnd = 4200;
    this.duration = 5200;
    const outline = starOutline(this.cx, this.cy, 62, 26, 5);
    this.particles = outline.map((pt) => ({
      home: pt,
      x: pt.x, y: pt.y,
      vx: (pt.x - this.cx) * (0.05 + Math.random() * 0.05),
      vy: (pt.y - this.cy) * (0.05 + Math.random() * 0.05),
      spin: Math.random() * Math.PI,
    }));
    // add extra sparkle particles for a fuller burst
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 60 + Math.random() * 40;
      this.particles.push({
        home: { x: this.cx + Math.cos(a) * 44, y: this.cy + Math.sin(a) * 44 },
        x: this.cx, y: this.cy,
        vx: Math.cos(a) * (2 + Math.random() * 3),
        vy: Math.sin(a) * (2 + Math.random() * 3),
        spin: Math.random() * Math.PI, spark: true,
      });
    }
  }
  step(ctx, t) {
    const elapsed = performance.now() - this.start;
    if (elapsed > this.duration) return false;

    if (elapsed < this.explodeEnd) {
      const p = elapsed / this.explodeEnd;
      this.particles.forEach((pt) => {
        pt.x += pt.vx; pt.y += pt.vy; pt.vx *= 0.96; pt.vy *= 0.96;
      });
    } else if (elapsed < this.reformEnd) {
      const p = easeOutCubic((elapsed - this.explodeEnd) / (this.reformEnd - this.explodeEnd));
      this.particles.forEach((pt) => {
        pt.x = lerp(pt.x, pt.home.x, 0.09);
        pt.y = lerp(pt.y, pt.home.y, 0.09);
      });
    }

    const fade = elapsed > this.holdEnd ? 1 - (elapsed - this.holdEnd) / (this.duration - this.holdEnd) : 1;

    // reformed star outline glow once mostly settled
    if (elapsed > this.reformEnd) {
      const pts = starOutline(this.cx, this.cy, 62, 26, 5);
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fillStyle = `rgba(139,127,255,${0.25 * fade})`;
      ctx.shadowColor = "rgba(139,127,255,0.9)";
      ctx.shadowBlur = 24;
      ctx.fill();
    }

    this.particles.forEach((pt) => {
      const size = pt.spark ? 2.2 : 4;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, size, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${pt.spark ? "63,224,208" : "139,127,255"},${fade})`;
      ctx.shadowColor = "rgba(139,127,255,0.8)";
      ctx.shadowBlur = 12;
      ctx.fill();
    });

    return true;
  }
}

/* ---------------- ○ Circle: settles into a perfect glowing ring ---------------- */
class CircleFX {
  constructor(origin) {
    this.cx = origin.x; this.cy = origin.y;
    this.start = performance.now();
    this.duration = 3400;
  }
  step(ctx, t) {
    const elapsed = performance.now() - this.start;
    const p = elapsed / this.duration;
    if (p > 1) return false;
    const fade = p > 0.75 ? 1 - (p - 0.75) / 0.25 : Math.min(1, elapsed / 300);
    const r = 50 + Math.sin(elapsed / 500) * 3;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(63,224,208,${fade})`;
    ctx.shadowColor = "rgba(63,224,208,0.9)";
    ctx.shadowBlur = 22;
    ctx.lineWidth = 4;
    ctx.stroke();
    return true;
  }
}

window.ShapeTheater = ShapeTheater;
