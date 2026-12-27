// Crop and position a photo before it is uploaded. Resolves with a File, or null when the owner cancels.
// The chosen file is never changed: the crop is a new image drawn in the browser.
import { el } from './util.js';

export async function cropImage(file, { ratio, width, label }) {
  const url = URL.createObjectURL(file), img = el('img', { alt: '', draggable: false, src: url });
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('this image could not be opened. Choose another file.'); }
  const iw = img.naturalWidth, ih = img.naturalHeight, frame = el('div', { class: 'crop-frame', tabindex: '0', role: 'group', 'aria-label': 'Photo position. Drag, or use the arrow keys.' }, img);
  frame.style.aspectRatio = String(ratio); frame.style.maxWidth = `min(100%, calc(56dvh * ${ratio}))`;
  const zoom = el('input', { type: 'range', min: '1', max: '4', step: '0.01', id: 'cropZoom' }); zoom.value = 1;
  // cx, cy: the point of the photo at the centre of the frame, from 0 to 1.
  let cx = .5, cy = .5;
  const crop = () => {
    const base = Math.min(iw, ih * ratio), w = base / zoom.value, h = w / ratio, clamp = (v, half) => Math.min(1 - half, Math.max(half, v));
    cx = clamp(cx, w / iw / 2); cy = clamp(cy, h / ih / 2); return { w, h, x: cx * iw - w / 2, y: cy * ih - h / 2 };
  };
  const draw = () => { const c = crop(), pct = v => v * 100 + '%'; Object.assign(img.style, { width: pct(iw / c.w), height: pct(ih / c.h), left: pct(-c.x / c.w), top: pct(-c.y / c.h) }); };
  const shift = (dx, dy) => { const c = crop(); cx += dx * c.w / iw; cy += dy * c.h / ih; draw(); };
  let last = null;
  frame.onpointerdown = e => { last = [e.clientX, e.clientY]; frame.setPointerCapture(e.pointerId); };
  frame.onpointermove = e => { if (!last) return; shift((last[0] - e.clientX) / frame.clientWidth, (last[1] - e.clientY) / frame.clientHeight); last = [e.clientX, e.clientY]; };
  frame.onpointerup = frame.onpointercancel = () => { last = null; };
  frame.onwheel = e => { e.preventDefault(); zoom.value = +zoom.value - Math.sign(e.deltaY) * .1; draw(); };
  frame.onkeydown = e => { const d = { ArrowLeft: [-.03, 0], ArrowRight: [.03, 0], ArrowUp: [0, -.03], ArrowDown: [0, .03] }[e.key]; if (d) { e.preventDefault(); shift(...d); } };
  zoom.oninput = draw; draw();
  return new Promise((resolve, reject) => {
    const dlg = el('dialog', { class: 'crop', 'aria-label': `Position ${label.toLowerCase()}` });
    const done = v => { if (dlg.open) dlg.close(); dlg.remove(); URL.revokeObjectURL(url); resolve(v); };
    const use = () => {
      const c = crop(), w = Math.max(1, Math.round(Math.min(width, c.w))), canvas = el('canvas', { width: w, height: Math.max(1, Math.round(w / ratio)) });
      canvas.getContext('2d').drawImage(img, c.x, c.y, c.w, c.h, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(b => { if (!b) { done(null); return reject(new Error('the photo could not be cropped. Try “Use whole photo”.')); } done(new File([b], file.name.replace(/\.\w+$/, '') + (b.type === 'image/webp' ? '.webp' : '.png'), { type: b.type })); }, 'image/webp', .92);
    };
    const b = (text, onclick, cls = 'btn sm') => el('button', { type: 'button', class: cls, onclick }, text);
    dlg.append(el('h3', {}, `Position ${label.toLowerCase()}`), frame, el('div', { class: 'field' }, el('label', { for: 'cropZoom' }, 'Zoom'), zoom), el('div', { class: 'actions' }, b('Use crop', use, 'btn p sm'), b('Use whole photo', () => done(file)), b('Cancel', () => done(null))));
    dlg.addEventListener('cancel', e => { e.preventDefault(); e.stopPropagation(); done(null); });
    document.body.append(dlg); dlg.showModal(); frame.focus();
  });
}
