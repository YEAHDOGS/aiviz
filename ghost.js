'use strict';
/*
 * Ghost field engine — two-population kinematogram.
 *
 * Glyph dots live only inside the glyph and flow up. Field dots live
 * only outside it and flow down. A dot that crosses the boundary
 * respawns at a fresh uniform-random point inside its own region.
 * Both populations are kept at the SAME density, so at every instant
 * the full field is one uniform random dot distribution — a single
 * frame (screenshot, AI vision input) contains zero information about
 * the text. The text exists only in the opposing motion, which human
 * vision groups and reads.
 */

const FIELDS = [];
let frozen = false;

function buildField(canvas, lines, fontSpec) {
  const wrap = canvas.parentElement;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return null;
  canvas.width = W * dpr; canvas.height = H * dpr;

  // --- text mask ---
  const mask = document.createElement('canvas');
  mask.width = W; mask.height = H;
  const m = mask.getContext('2d', { willReadFrequently: true });
  m.fillStyle = '#000'; m.fillRect(0, 0, W, H);
  m.fillStyle = '#fff'; m.textAlign = 'center'; m.textBaseline = 'middle';

  const base = parseInt((fontSpec.match(/(\d+)px/) || [0, 64])[1], 10);
  let size = base;
  m.font = fontSpec.replace(/\d+px/, size + 'px');
  const widest = Math.max(...lines.map(l => m.measureText(l).width));
  if (widest > W - 24) {
    size = Math.floor(size * (W - 24) / widest);
    m.font = fontSpec.replace(/\d+px/, size + 'px');
  }
  const lh = size * 1.18;
  const y0 = H / 2 - lh * (lines.length - 1) / 2;
  lines.forEach((l, i) => m.fillText(l, W / 2, y0 + i * lh));
  const px = m.getImageData(0, 0, W, H).data;

  // --- region point pools (subsampled pixel coords, per region) ---
  const inPts = [], outPts = [];
  const step = 2;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      (px[(y * W + x) * 4] > 110 ? inPts : outPts).push([x, y]);
    }
  }
  if (!inPts.length || !outPts.length) return null;

  const gap = W < 480 ? 6 : 7;
  const density = 1 / (gap * gap);           // dots per px², both regions
  const total = Math.round(W * H * density);
  const inCount = Math.round(total * inPts.length / (inPts.length + outPts.length));
  const pick = pts => {
    const p = pts[(Math.random() * pts.length) | 0];
    return { x: p[0] + Math.random() * step, y: p[1] + Math.random() * step };
  };
  const dots = [];
  for (let i = 0; i < inCount; i++) dots.push({ ...pick(inPts), g: true, j: Math.random() * 6.2832 });
  for (let i = inCount; i < total; i++) dots.push({ ...pick(outPts), g: false, j: Math.random() * 6.2832 });

  return {
    canvas, ctx: canvas.getContext('2d'), dots, px, inPts, outPts, pick,
    W, H, dpr, dt: 0, size: Math.max(1.4, gap * 0.19)
  };
}

function insideGlyph(f, x, y) {
  const xi = x | 0, yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= f.W || yi >= f.H) return false;
  return f.px[(yi * f.W + xi) * 4] > 110;
}

function drawField(f, t) {
  const { ctx, dots, W, H, dpr } = f;
  const speed = 36; // px per second
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e8e8e6';
  for (const d of dots) {
    if (!frozen) {
      d.y += (d.g ? -speed : speed) * f.dt;
      // Crossed into the other region or off the canvas: respawn inside
      // its own region at a uniform-random point. Density never moves.
      // (The bounds check matters: out-of-bounds reads as "outside",
      // which equals a field dot's own region — without it, field dots
      // drain off the bottom edge and never come back.)
      if (d.y < -3 || d.y > H + 3 || insideGlyph(f, d.x, d.y) !== d.g) {
        const p = f.pick(d.g ? f.inPts : f.outPts);
        d.x = p.x; d.y = p.y;
      }
    }
    const jx = Math.sin(t / 340 + d.j) * 0.7;
    ctx.beginPath();
    ctx.arc(d.x + jx, d.y, f.size, 0, 6.2832);
    ctx.fill();
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  for (const f of FIELDS) { f.dt = dt; drawField(f, now); }
  requestAnimationFrame(loop);
}

function initField(canvas, lines) {
  const font = canvas.dataset.font || '700 64px system-ui, sans-serif';
  const rebuild = () => {
    const f = buildField(canvas, lines, font);
    if (!f) return;
    const i = FIELDS.findIndex(o => o.canvas === canvas);
    if (i >= 0) FIELDS[i] = f; else FIELDS.push(f);
    drawField(f, performance.now());
  };
  rebuild();
  new ResizeObserver(() => rebuild()).observe(canvas.parentElement);
  return { setLines(newLines) { lines = newLines; rebuild(); } };
}

// --- static fields from markup ---
document.querySelectorAll('canvas.ghost[data-lines]').forEach(c => {
  initField(c, c.dataset.lines.split('|'));
});

// --- captcha ---
const WORDS = ['PHANTOM', 'VELVET', 'CIPHER', 'MOTION', 'STATIC', 'ORBIT', 'SIGNAL', 'MIRAGE', 'VECTOR', 'GHOST'];
let captchaWord = '';
const cap = initField(document.getElementById('captchaCanvas'), ['····']);
function newCaptcha() {
  captchaWord = WORDS[Math.floor(Math.random() * WORDS.length)];
  cap.setLines([captchaWord]);
  document.getElementById('captchaInput').value = '';
  document.getElementById('captchaMsg').textContent = '';
  document.getElementById('captchaMsg').className = 'captcha-msg';
}
newCaptcha();
document.getElementById('captchaNew').addEventListener('click', newCaptcha);
document.getElementById('captchaForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = document.getElementById('captchaInput').value.trim().toUpperCase();
  const msg = document.getElementById('captchaMsg');
  if (v === captchaWord) {
    msg.textContent = 'HUMAN. No frame of that word ever existed.';
    msg.className = 'captcha-msg ok';
  } else {
    msg.textContent = 'NOT QUITE. Watch the motion, not a moment.';
    msg.className = 'captcha-msg no';
  }
});

// --- AI view: freeze every field = the single frame a screenshot gets ---
const btn = document.getElementById('aiViewBtn');
btn.addEventListener('click', () => {
  frozen = !frozen;
  btn.textContent = frozen ? 'AI VIEW: ON — THIS IS ALL IT GETS' : 'AI VIEW: OFF';
  btn.classList.toggle('on', frozen);
  btn.setAttribute('aria-pressed', String(frozen));
  document.body.classList.toggle('frozen', frozen);
});

requestAnimationFrame(loop);
