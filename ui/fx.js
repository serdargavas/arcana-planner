// Light and motion. Nothing here carries information, and all of it is off under reduced motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const COLORS = { punishment: '255,92,72', indomitable: '255,70,60', protection: '255,214,120', vigor: '255,190,90', magic: '120,205,255' };
let canvas; let ctx; let stage;
let color = COLORS.protection;
let embers = []; let sparks = [];
let raf = 0; let last = 0; let seen = true;
const sprites = {};

function sprite(rgb) {
  if (sprites[rgb]) return sprites[rgb];
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,250,235,1)');
  r.addColorStop(0.22, `rgba(${rgb},.9)`);
  r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return (sprites[rgb] = c);
}

const ember = (w, h, any) => ({ x: Math.random() * w, y: any ? Math.random() * h : h + 10, v: 12 + Math.random() * 26, s: 3 + Math.random() * 9, p: Math.random() * 7, rgb: color });

function frame(t) {
  raf = 0;
  const dt = Math.min(0.05, (t - last) / 1000 || 0);
  last = t;
  const w = canvas.clientWidth; const h = canvas.clientHeight;
  const k = Math.min(1.5, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const n = w < 640 ? 18 : 42;
  while (embers.length < n) embers.push(ember(w, h, true));
  embers.length = n;
  embers.forEach((e, i) => {
    e.y -= e.v * dt; e.p += dt;
    if (e.y < -12) { embers[i] = ember(w, h); return; }
    ctx.globalAlpha = Math.max(0, 0.25 + 0.45 * Math.sin(e.p * 1.7)) * Math.min(1, e.y / 90);
    ctx.drawImage(sprite(e.rgb), e.x + Math.sin(e.p) * 14 - e.s / 2, e.y - e.s / 2, e.s, e.s);
  });
  sparks = sparks.filter(s => (s.life -= dt) > 0);
  for (const s of sparks) {
    s.vy += 260 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    ctx.globalAlpha = Math.min(1, s.life * 1.6);
    ctx.drawImage(sprite(s.rgb), s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
  }
  wake();
}
function wake() { if (!raf && seen && !document.hidden && !still.matches) raf = requestAnimationFrame(frame); }

export function start() {
  canvas = document.getElementById('fx');
  stage = canvas.parentElement;
  ctx = canvas.getContext('2d');
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  still.addEventListener('change', () => { ctx.clearRect(0, 0, canvas.width, canvas.height); wake(); });
  wake();
  // Cards lean towards the pointer and the light follows it.
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let card = null;
  const flat = () => { card?.removeAttribute('style'); card = null; };
  stage.addEventListener('pointermove', e => {
    const c = e.target.closest('.card');
    if (c !== card) flat();
    if (!c || still.matches) return;
    card = c;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    c.style.cssText = `--rx:${((0.5 - y) * 14).toFixed(1)}deg;--ry:${((x - 0.5) * 16).toFixed(1)}deg;--mx:${(x * 100).toFixed(0)}%;--my:${(y * 100).toFixed(0)}%`;
  });
  stage.addEventListener('pointerleave', flat);
}

export const tint = set => { color = COLORS[set] ?? COLORS.protection; };

export function burst(el, set) {
  if (still.matches || !el) return;
  const a = el.getBoundingClientRect(); const b = canvas.getBoundingClientRect();
  for (let i = 0; i < 70; i++) {
    const d = Math.random() * Math.PI * 2; const v = 80 + Math.random() * 280;
    sparks.push({ x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, vx: Math.cos(d) * v, vy: Math.sin(d) * v - 90, s: 5 + Math.random() * 13, life: 0.6 + Math.random() * 0.9, rgb: COLORS[set] ?? COLORS.protection });
  }
  wake();
}

const play = (el, frames, opts) => { if (el && !still.matches) el.animate(frames, { easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards', ...opts }); };
export const deal = els => els.forEach((el, i) => play(el, [{ opacity: 0, transform: 'translateY(60px) rotate(-7deg) scale(.86)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: i * 80 }));
export const flip = el => play(el, [{ transform: 'perspective(900px) rotateY(0)' }, { transform: 'perspective(900px) rotateY(90deg)', offset: 0.45 }, { transform: 'perspective(900px) rotateY(-24deg)', offset: 0.6 }, { transform: 'perspective(900px) rotateY(0)' }], { duration: 620 });
export const rise = els => [...els].forEach((el, i) => play(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: i * 45 }));
export const pop = el => play(el, [{ transform: 'scale(1.16)', filter: 'brightness(1.6)' }, { transform: 'none', filter: 'none' }], { duration: 420 });
export const gleam = el => play(el, [{ backgroundPosition: '130% 0' }, { backgroundPosition: '-60% 0' }], { duration: 1500, easing: 'ease-in-out' });

// Parts further down fade in the first time they scroll into view.
let watcher = null;
export function reveal(els) {
  watcher?.disconnect();
  if (still.matches) return;
  watcher = new IntersectionObserver(list => {
    let i = 0;
    for (const e of list) if (e.isIntersecting) {
      watcher.unobserve(e.target);
      play(e.target, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: Math.min(i++, 8) * 45 });
    }
  });
  els.forEach(el => watcher.observe(el));
}
