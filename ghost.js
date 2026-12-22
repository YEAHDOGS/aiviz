'use strict';
/*
 * Ghost field engine.
 * A full field of identical dots. Dots inside a glyph drift up, dots outside
 * drift down. Uniform distribution is preserved, so any single frame is
 * indistinguishable from static. Humans group by common motion and read.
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

  // Fit font size down until the widest line fits.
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

  // --- dot field ---
  const gap = W < 480 ? 6 : 7;
  const dots = [];
  for (let y = gap / 2; y < H; y += gap) {
    for (let x = gap / 2; x < W; x += gap) {
      const inside = px[(((y | 0) * W) + (x | 0)) * 4] > 110;
      dots.push({
        x: x + (Math.random() - .5) * 2,
        y: y + (Math.random() - .5) * 2,
        g: inside,
        j: Math.random() * Math.PI * 2
      });
    }
  }
  return { canvas, ctx: canvas.getContext('2d'), dots, W, H, dpr, dt: 0, size: Math.max(1.4, gap * 0.19) };
}

function drawField(f, t) {
  const { ctx, dots, W, H, dpr } = f;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e8e8e6';
  // Opposing oscillation: glyph dots and field dots swing against each
  // other, so the pattern never dissolves the way straight drift does.
  const amp = 7, w = 2.4; // px, rad/s
  const ph = frozen ? 0 : t / 1000 * w;
  for (const d of dots) {
    const yo = Math.sin(ph + (d.g ? 0 : Math.PI)) * amp;
    const jx = Math.sin(t / 340 + d.j) * 0.7;
    ctx.beginPath();
    ctx.arc(d.x + jx, d.y + yo, f.size, 0, 6.2832);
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

// --- AI view: freeze every field = the frame a screenshot (and an AI) gets ---
const btn = document.getElementById('aiViewBtn');
btn.addEventListener('click', () => {
  frozen = !frozen;
  btn.textContent = frozen ? 'AI VIEW: ON — THIS IS ALL IT GETS' : 'AI VIEW: OFF';
  btn.classList.toggle('on', frozen);
  btn.setAttribute('aria-pressed', String(frozen));
  document.body.classList.toggle('frozen', frozen);
});

requestAnimationFrame(loop);
