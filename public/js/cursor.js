// The chip pointer itself is a CSS cursor image, so it is as fast and precise as the system one and works inside dialogs.
// This file adds what a cursor image cannot do: a short circuit trail, a pulse, and pins that light up around controls.
import { el, reducedMotion } from './util.js';
const NS = 'http://www.w3.org/2000/svg', HOT = 'a,button,summary,select,label,[role=option],.glow', TEXT = 'input:not([type=checkbox]):not([type=range]):not([type=file]),textarea';
export function initCursor() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || reducedMotion.matches) return;
  const layer = document.createElementNS(NS, 'svg'), halo = el('div', { id: 'halo', 'aria-hidden': 'true' }, el('i'), el('span')), label = halo.lastChild; layer.id = 'trace'; layer.setAttribute('aria-hidden', 'true');
  const paths = Array.from({ length: 6 }, () => { const p = document.createElementNS(NS, 'path'); layer.append(p); return p; }); document.body.append(layer, halo);
  let last = null, n = 0;
  const off = () => { halo.className = ''; last = null; };
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return off();
    const t = e.target.closest ? e.target : document.body, card = t.closest('.glow'), hot = t.closest(HOT), typing = t.closest(TEXT), x = e.clientX, y = e.clientY;
    if (card) { const r = card.getBoundingClientRect(); card.style.setProperty('--mx', `${x - r.left}px`); card.style.setProperty('--my', `${y - r.top}px`); }
    if (typing) return off();
    halo.style.transform = `translate(${x}px,${y}px)`; halo.className = hot ? 'on hot' : 'on';
    const text = t.closest('.shot,.cert-open') ? 'View' : t.closest('a[target=_blank]') ? 'Open' : ''; if (label.textContent !== text) label.textContent = text;
    if (!last) { last = [x, y]; return; }
    const dx = x - last[0], dy = y - last[1]; if (Math.hypot(dx, dy) < 34) return;
    // One right-angled board trace with a pad at its start.
    const p = paths[n++ % paths.length], [a, b] = last; p.setAttribute('d', `M${a - 2} ${b}a2 2 0 1 0 4 0a2 2 0 1 0-4 0M${a} ${b}${Math.abs(dx) > Math.abs(dy) ? `H${x}V${y}` : `V${y}H${x}`}`);
    p.animate([{ opacity: .5 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }); last = [x, y];
  }, { passive: true });
  addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') halo.firstChild.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], 260); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', off);
}
