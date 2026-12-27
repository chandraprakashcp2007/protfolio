// About section visual: a small layered network drawn on a 2D canvas. Topic labels are real buttons, so they work with keyboard and touch.
import { $, el, animateWhileVisible, reducedMotion } from './util.js';

const TOPICS = [
  { id: 'Python', node: [0, 1], text: 'My primary programming language, and where most of my AI experiments start.' },
  { id: 'ML', node: [1, 5], text: 'Machine learning: models that learn patterns from data instead of following hand-written rules.' },
  { id: 'NLP', node: [2, 1], text: 'Natural language processing: turning human language into something a model can work with.' },
  { id: 'LLM', node: [2, 6], text: 'Large language models: networks trained to predict text, one token at a time.' },
  { id: 'RAG', node: [3, 2], text: 'Retrieval-augmented generation: looking up relevant documents first, then answering from them.' },
  { id: 'GenAI', node: [4, 2], text: 'Generative AI: the field I am working towards as an engineer.' }
];
const COUNTS = [4, 7, 8, 6, 4];
const rand = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function initNeural() {
  const box = $('neural'), canvas = $('neuralCanvas'), caption = $('neuralCaption'), cx = canvas.getContext('2d');
  const nodes = [], layers = COUNTS.map((count, l) => Array.from({ length: count }, (_, i) => {
    const s = l * 20 + i, n = { l, i, x: (l / 4 - .5) * 1.7 + (rand(s) - .5) * .12, y: ((i + .5) / count - .5) * (1.05 + count * .075) + (rand(s + 7) - .5) * .06, z: (rand(s + 13) - .5) * 1.1, out: [], in: [] };
    nodes.push(n); return n;
  }));
  const edges = [];
  layers.slice(0, -1).forEach((layer, l) => layer.forEach(a => {
    [...layers[l + 1]].sort((p, q) => Math.abs(p.y - a.y) + rand(p.i + a.i * 9) * .35 - Math.abs(q.y - a.y) - rand(q.i + a.i * 9) * .35).slice(0, 3).forEach(b => { const e = { a, b, on: false }; edges.push(e); a.out.push(e); b.in.push(e); });
  }));
  const pulses = Array.from({ length: 22 }, (_, i) => ({ e: edges[Math.floor(rand(i + 50) * edges.length)], t: rand(i + 90), v: .008 + rand(i + 30) * .01 }));
  let W = 0, H = 0, yaw = -.28, pitch = .1, targetYaw = yaw, targetPitch = pitch, active = null, last = 0;

  const buttons = TOPICS.map(t => {
    const b = el('button', { type: 'button', class: 'net-label', 'aria-pressed': 'false', onclick: () => select(t), onpointerenter: e => { if (e.pointerType === 'mouse') select(t); } }, t.id);
    t.n = layers[t.node[0]][t.node[1]]; box.append(b); return b;
  });
  box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { select(null); targetYaw = -.28; targetPitch = .1; } });
  box.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || reducedMotion.matches) return; const r = box.getBoundingClientRect(); targetYaw = -.28 + ((e.clientX - r.left) / r.width - .5) * .5; targetPitch = .1 + ((e.clientY - r.top) / r.height - .5) * .3; });

  function select(t) {
    if (t === active) return; active = t; edges.forEach(e => { e.on = false; });
    if (t) { const walk = (n, dir) => n[dir].forEach(e => { if (!e.on) { e.on = true; walk(dir === 'out' ? e.b : e.a, dir); } }); walk(t.n, 'out'); walk(t.n, 'in'); }
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(TOPICS[i] === t)));
    caption.textContent = t ? t.text : caption.dataset.idle; if (reducedMotion.matches) draw(0);
  }
  function resize() {
    const r = box.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 1.75); W = r.width; H = r.height;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); cx.setTransform(d, 0, 0, d, 0, 0); draw(last);
  }
  function draw(t) {
    if (!W) return; last = t; yaw += (targetYaw - yaw) * .07; pitch += (targetPitch - pitch) * .07;
    const ya = yaw + (t ? Math.sin(t / 5200) * .13 : 0), cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pitch), sp = Math.sin(pitch), sx = W * .45, sy2 = H * .6;
    for (const n of nodes) { const x = n.x * cy + n.z * sy, z = -n.x * sy + n.z * cy, y = n.y * cp - z * sp, d = 3.2 / (3.2 + z * cp + n.y * sp); n.px = W / 2 + x * sx * d; n.py = H / 2 + y * sy2 * d + 10; n.d = d; }
    cx.clearRect(0, 0, W, H);
    for (const e of edges) { cx.strokeStyle = e.on ? 'rgba(255,60,50,.62)' : active ? 'rgba(255,255,255,.05)' : `rgba(255,255,255,${.1 + (e.a.d - .7) * .2})`; cx.lineWidth = e.on ? 1.3 : 1; cx.beginPath(); cx.moveTo(e.a.px, e.a.py); cx.lineTo(e.b.px, e.b.py); cx.stroke(); }
    for (const p of pulses) {
      if (t) { p.t += p.v; if (p.t >= 1) { const o = p.e.b.out; p.e = o.length ? o[Math.floor(Math.random() * o.length)] : layers[0][Math.floor(Math.random() * layers[0].length)].out[0]; p.t = 0; } }
      if (active && !p.e.on) continue;
      const { a, b } = p.e, tail = Math.max(0, p.t - .2), at = (k, q) => a[k] + (b[k] - a[k]) * q;
      cx.strokeStyle = 'rgba(255,45,45,.85)'; cx.lineWidth = 2 * a.d; cx.beginPath(); cx.moveTo(at('px', tail), at('py', tail)); cx.lineTo(at('px', p.t), at('py', p.t)); cx.stroke();
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(at('px', p.t), at('py', p.t), 1.7 * a.d, 0, 7); cx.fill();
    }
    for (const n of nodes) {
      const lit = active && (n === active.n || n.in.some(e => e.on) || n.out.some(e => e.on)), r = (n === active?.n ? 8 : 4.6) * n.d;
      cx.globalAlpha = active && !lit ? .3 : 1; cx.fillStyle = '#0b0b0b'; cx.strokeStyle = lit ? '#FF2D2D' : `rgba(255,255,255,${.3 + (n.d - .75) * .9})`; cx.lineWidth = 1.5;
      cx.beginPath(); cx.arc(n.px, n.py, r, 0, 7); cx.fill(); cx.stroke();
      if (lit) { cx.fillStyle = '#FF2D2D'; cx.beginPath(); cx.arc(n.px, n.py, r * .45, 0, 7); cx.fill(); }
    }
    cx.globalAlpha = 1;
    TOPICS.forEach((q, i) => { const b = buttons[i], w = b.offsetWidth, x = Math.max(4, Math.min(W - w - 4, q.n.px - w / 2)); b.style.transform = `translate(${x.toFixed(1)}px,${Math.max(4, q.n.py - b.offsetHeight - 10).toFixed(1)}px)`; });
  }
  new ResizeObserver(resize).observe(box); animateWhileVisible(box, draw, 30);
}
