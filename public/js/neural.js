// About section visual: a small layered network wired through a central AI processor, drawn on a 2D canvas. Topic labels are real buttons, so they work with keyboard and touch.
import { $, el, animateWhileVisible, reducedMotion } from './util.js';

const TOPICS = [
  { id: 'Python', node: [0, 1], text: 'My primary programming language, and where most of my AI experiments start.' },
  { id: 'ML', node: [1, 5], text: 'Machine learning: models that learn patterns from data instead of following hand-written rules.' },
  { id: 'NLP', node: [2, 1], text: 'Natural language processing: turning human language into something a model can work with.' },
  { id: 'LLM', node: [2, 4], text: 'Large language models: networks trained to predict text, one token at a time.' },
  { id: 'RAG', node: [3, 2], text: 'Retrieval-augmented generation: looking up relevant documents first, then answering from them.' },
  { id: 'GenAI', node: [4, 2], text: 'Generative AI: the field I am working towards as an engineer.' }
];
const COUNTS = [4, 7, 6, 6, 4];
const CP = [new Path2D('M806 220H595a160 160 0 0 0 0 320H735V468H600a91 91 0 0 1 0-183H740ZM833 220H1008a122 122 0 0 1 0 244H862L915 377H1000a46 46 0 0 0 0-92H775ZM790 350H912L830 447V556L757 628V392Z'), new Path2D('M443 472C370 500 318 552 350 574C400 608 650 532 860 443C1050 362 1215 270 1242 215C1258 166 1120 168 1000 205C1110 186 1200 184 1190 218C1168 275 1010 352 850 420C640 508 430 565 388 550C368 538 400 500 443 472Z')];
const rand = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function initNeural() {
  const box = $('neural'), canvas = $('neuralCanvas'), caption = $('neuralCaption'), cx = canvas.getContext('2d');
  const nodes = [], layers = COUNTS.map((count, l) => Array.from({ length: count }, (_, i) => {
    const s = l * 20 + i, n = { l, i, x: (l / 4 - .5) * 1.7 + (rand(s) - .5) * .12, y: ((i + .5) / count - .5) * (1.05 + count * .075) + (rand(s + 7) - .5) * .06, z: (rand(s + 13) - .5) * 1.1, out: [], in: [] };
    // The middle layer leaves room for the processor.
    if (l === 2) { n.y = [-.7, -.55, -.42, .44, .57, .7][i]; n.x = [.02, -.2, .22, .16, -.22, .02][i]; }
    nodes.push(n); return n;
  }));
  const edges = [];
  layers.slice(0, -1).forEach((layer, l) => layer.forEach(a => {
    [...layers[l + 1]].sort((p, q) => Math.abs(p.y - a.y) + rand(p.i + a.i * 9) * .35 - Math.abs(q.y - a.y) - rand(q.i + a.i * 9) * .35).slice(0, 3).forEach(b => { const e = { a, b, on: false }; edges.push(e); a.out.push(e); b.in.push(e); });
  }));
  // The processor: lit side pins take input from layer 1 and feed layer 3 through right-angled board traces.
  const chip = { l: 2, i: -1, x: 0, y: 0, z: 0, chip: true, out: [], in: [] };
  [1, 3, 5].forEach((i, k) => { const e = { a: layers[1][i], b: chip, pin: k - 1, trace: true, on: false }; edges.push(e); e.a.out.push(e); chip.in.push(e); });
  [0, 2, 4].forEach((i, k) => { const e = { a: chip, b: layers[3][i], pin: k - 1, trace: true, on: false }; edges.push(e); e.b.in.push(e); chip.out.push(e); });
  const pulses = Array.from({ length: 22 }, (_, i) => ({ e: i < 6 ? edges[edges.length - 6 + i] : edges[Math.floor(rand(i + 50) * edges.length)], t: rand(i + 90), v: .008 + rand(i + 30) * .01 }));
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
  // Every link is a list of points; a pulse at 0..1 is placed by distance along it.
  function route(e) {
    if (!e.trace) return [[e.a.px, e.a.py], [e.b.px, e.b.py]];
    const h = chipSize() / 2, node = e.a.chip ? e.b : e.a, dir = e.a.chip ? 1 : -1, px = chip.px + dir * (h + 7), py = chip.py + e.pin * h * .56, dy = node.py - py, bend = Math.min(Math.abs(dy), Math.abs(node.px - px) * .6), kx = node.px - dir * Math.max(12, (Math.abs(node.px - px) - bend) * .4);
    const p = [[px, py], [kx - dir * bend, py], [kx, node.py], [node.px, node.py]]; return e.a.chip ? p : p.reverse();
  }
  const chipSize = () => Math.max(74, Math.min(W, H) * .19);
  function along(p, t) {
    const len = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])); let d = t * len.reduce((a, b) => a + b, 0), i = 0;
    while (i < len.length - 1 && d > len[i]) d -= len[i++];
    const k = len[i] ? Math.min(1, d / len[i]) : 0; return [p[i][0] + (p[i + 1][0] - p[i][0]) * k, p[i][1] + (p[i + 1][1] - p[i][1]) * k, i];
  }
  function drawChip() {
    const s = chipSize(), x = chip.px - s / 2, y = chip.py - s / 2, lit = active && chip.in.concat(chip.out).some(e => e.on);
    cx.strokeStyle = '#8b8b93'; cx.lineWidth = 2; cx.beginPath();
    for (let i = 0; i < 6; i++) { const q = s * (.14 + i * .144); cx.moveTo(x + q, y); cx.lineTo(x + q, y - 7); cx.moveTo(x + q, y + s); cx.lineTo(x + q, y + s + 7); cx.moveTo(x, y + q); cx.lineTo(x - 7, y + q); cx.moveTo(x + s, y + q); cx.lineTo(x + s + 7, y + q); }
    cx.stroke(); cx.fillStyle = '#121214'; cx.strokeStyle = lit ? '#FF2D2D' : '#5d5d65'; cx.lineWidth = 1.5; cx.beginPath(); cx.roundRect(x, y, s, s, 7); cx.fill(); cx.stroke();
    cx.strokeStyle = '#33333a'; cx.strokeRect(x + s * .1, y + s * .1, s * .8, s * .8);
    const k = s * .7 / 940; cx.save(); cx.translate(chip.px - 790 * k, chip.py - 400 * k); cx.scale(k, k); cx.fillStyle = '#d2d2d8'; cx.fill(CP[0]); cx.fillStyle = '#FF2D2D'; cx.fill(CP[1]); cx.restore();
  }
  function draw(t) {
    if (!W) return; last = t; yaw += (targetYaw - yaw) * .07; pitch += (targetPitch - pitch) * .07;
    const ya = yaw + (t ? Math.sin(t / 5200) * .13 : 0), cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pitch), sp = Math.sin(pitch), sx = W * .45, sy2 = H * .6;
    for (const n of nodes) { const x = n.x * cy + n.z * sy, z = -n.x * sy + n.z * cy, y = n.y * cp - z * sp, d = 3.2 / (3.2 + z * cp + n.y * sp); n.px = W / 2 + x * sx * d; n.py = H / 2 + y * sy2 * d + 10; n.d = d; }
    chip.px = W / 2; chip.py = H / 2; chip.d = 1; for (const e of edges) e.p = route(e);
    cx.clearRect(0, 0, W, H);
    for (const e of edges) { cx.strokeStyle = e.on ? 'rgba(255,60,50,.62)' : active ? 'rgba(255,255,255,.05)' : `rgba(255,255,255,${.1 + (e.a.d - .7) * .2})`; if (e.trace && !e.on) cx.strokeStyle = active ? 'rgba(200,200,210,.14)' : 'rgba(200,200,210,.42)'; cx.lineWidth = e.on || e.trace ? 1.4 : 1; cx.beginPath(); e.p.forEach((q, i) => i ? cx.lineTo(...q) : cx.moveTo(...q)); cx.stroke(); }
    for (const p of pulses) {
      if (t) { p.t += p.v; if (p.t >= 1) { const o = p.e.b.out; p.e = o.length ? o[Math.floor(Math.random() * o.length)] : layers[0][Math.floor(Math.random() * layers[0].length)].out[0]; p.t = 0; } }
      if (active && !p.e.on) continue;
      const { a } = p.e, from = along(p.e.p, Math.max(0, p.t - .2)), to = along(p.e.p, p.t);
      cx.strokeStyle = 'rgba(255,45,45,.85)'; cx.lineWidth = 2 * a.d; cx.beginPath(); cx.moveTo(from[0], from[1]); for (let i = from[2] + 1; i <= to[2]; i++) cx.lineTo(...p.e.p[i]); cx.lineTo(to[0], to[1]); cx.stroke();
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(to[0], to[1], 1.7 * a.d, 0, 7); cx.fill();
    }
    for (const n of nodes) {
      const lit = active && (n === active.n || n.in.some(e => e.on) || n.out.some(e => e.on)), r = (n === active?.n ? 8 : 4.6) * n.d;
      cx.globalAlpha = active && !lit ? .3 : 1; cx.fillStyle = '#0b0b0b'; cx.strokeStyle = lit ? '#FF2D2D' : `rgba(255,255,255,${.3 + (n.d - .75) * .9})`; cx.lineWidth = 1.5;
      cx.beginPath(); cx.arc(n.px, n.py, r, 0, 7); cx.fill(); cx.stroke();
      if (lit) { cx.fillStyle = '#FF2D2D'; cx.beginPath(); cx.arc(n.px, n.py, r * .45, 0, 7); cx.fill(); }
    }
    cx.globalAlpha = 1; drawChip();
    TOPICS.forEach((q, i) => { const b = buttons[i], w = b.offsetWidth, x = Math.max(4, Math.min(W - w - 4, q.n.px - w / 2)); b.style.transform = `translate(${x.toFixed(1)}px,${Math.max(4, q.n.py - b.offsetHeight - 10).toFixed(1)}px)`; });
  }
  new ResizeObserver(resize).observe(box); animateWhileVisible(box, draw, 30);
}
