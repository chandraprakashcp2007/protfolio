// Certificate carousel: native scroll-snap (so touch swipe works), buttons, arrow keys and a pausable slow advance.
import { $, el, extLink, formatDate, reducedMotion } from './util.js';
import { lazyPreview, openViewer } from './viewer.js';

const track = $('certificatesList'), prev = $('certPrev'), next = $('certNext'), pause = $('certPause');
let timer = 0, paused = false, onScreen = false, hold = false;
const step = () => { const c = track.children; return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : track.clientWidth; };
const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
const go = dir => {
  const behavior = reducedMotion.matches ? 'auto' : 'smooth';
  if (dir > 0 && atEnd()) track.scrollTo({ left: 0, behavior }); else if (dir < 0 && track.scrollLeft < 4) track.scrollTo({ left: track.scrollWidth, behavior }); else track.scrollBy({ left: dir * step(), behavior });
};
function schedule() {
  const scrolls = track.scrollWidth > track.clientWidth + 4; $('certControls').hidden = !scrolls; pause.hidden = reducedMotion.matches;
  clearInterval(timer); timer = 0;
  if (scrolls && !paused && !hold && onScreen && !document.hidden && !reducedMotion.matches) timer = setInterval(() => go(1), 4500);
}
prev.onclick = () => { go(-1); schedule(); }; next.onclick = () => { go(1); schedule(); };
pause.onclick = () => { paused = !paused; pause.textContent = paused ? 'Resume scrolling' : 'Pause scrolling'; schedule(); };
for (const [on, off] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout'], ['touchstart', 'touchend']]) { track.addEventListener(on, () => { hold = true; schedule(); }, { passive: true }); track.addEventListener(off, () => { hold = false; schedule(); }, { passive: true }); }
track.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(e.key === 'ArrowRight' ? 1 : -1); } });
new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; schedule(); }, { threshold: .3 }).observe(track);
new ResizeObserver(schedule).observe(track); document.addEventListener('visibilitychange', schedule); reducedMotion.addEventListener('change', schedule);

export function renderCertificates(certs) {
  const docs = certs.filter(c => c.documentUrl).map(c => ({ id: c.id, url: c.documentUrl, mimeType: c.document?.mimeType, title: c.title, meta: [c.issuer, formatDate(c.issueDate)].filter(Boolean).join(' · '), verify: c.credentialUrl }));
  track.replaceChildren(...certs.map(c => {
    const doc = docs.find(d => d.id === c.id), open = () => openViewer(docs, docs.indexOf(doc)); let preview;
    if (doc) { const box = el('div', { class: 'cert-page' }); preview = el('div', { class: 'cert-preview' }, box, el('button', { type: 'button', class: 'cert-open', 'aria-label': `Open ${c.title} full size`, onclick: open })); lazyPreview(box, doc, { alt: `${c.title} certificate`, width: 420 }); }
    else preview = el('div', { class: 'cert-preview none' }, el('img', { src: '/assets/brand/cp-monogram.svg', alt: '', width: 120, height: 61 }));
    return el('li', { class: 'cert-card glow' }, preview, el('div', { class: 'cert-body' }, el('h3', {}, c.title), el('p', { class: 'meta' }, [c.issuer, formatDate(c.issueDate)].filter(Boolean).join(' · ')), c.credentialId && el('p', { class: 'cred' }, 'Credential ID ', el('b', {}, c.credentialId)), c.description && el('p', { class: 'desc' }, c.description),
      el('div', { class: 'actions' }, doc && el('button', { type: 'button', class: 'btn sm', onclick: open }, 'View certificate'), extLink('Verify', c.credentialUrl, 'btn sm'))));
  }));
  track.scrollLeft = 0; schedule();
}
