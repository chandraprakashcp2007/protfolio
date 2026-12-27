// Crop, position and resize a photo in the browser. The chosen file itself is never changed; the results are new images.
import { el } from './util.js';
const RATIOS = { '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, Portrait: 1007 / 1291 };

async function open(file) {
  const url = URL.createObjectURL(file), img = el('img', { alt: '', draggable: false, src: url });
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error('this image could not be opened. Choose another file.'); }
  return { img, url };
}
// Draws the area at the given widths (never larger than the photo itself). Returns [{ file, width }], smallest first.
async function render(img, area, widths, name) {
  const full = Math.round(area.w), sizes = [...new Set(widths.map(w => Math.min(w, full)))].sort((a, b) => a - b), base = name.replace(/\.\w+$/, '');
  return Promise.all(sizes.map(width => new Promise((ok, no) => {
    const c = el('canvas', { width: Math.max(1, width), height: Math.max(1, Math.round(width * area.h / area.w)) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, area.x, area.y, area.w, area.h, 0, 0, c.width, c.height);
    c.toBlob(b => b ? ok({ width: c.width, file: new File([b], `${base}-${c.width}w.${b.type === 'image/webp' ? 'webp' : 'png'}`, { type: b.type }) }) : no(new Error('the photo could not be processed. Try a smaller one.')), 'image/webp', .9);
  })));
}
// The whole photo, scaled down for the web.
export async function optimise(file, width) {
  const { img, url } = await open(file); try { return (await render(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }, [width], file.name))[0].file; } finally { URL.revokeObjectURL(url); }
}
// Resolves with the rendered sizes, or null when the owner cancels.
export async function cropImage(file, { ratio: first, widths, label, fixed }) {
  const { img, url } = await open(file), iw = img.naturalWidth, ih = img.naturalHeight;
  const frame = el('div', { class: 'crop-frame', tabindex: '0', role: 'group', 'aria-label': 'Photo position. Drag, or use the arrow keys.' }, img), zoom = el('input', { type: 'range', min: '1', max: '4', step: '0.01', id: 'cropZoom' }), note = el('p', { class: 'field-error', role: 'alert' });
  // cx, cy: the point of the photo at the centre of the frame, from 0 to 1.
  let ratio = RATIOS[first], cx = .5, cy = .5; zoom.value = 1;
  const crop = () => {
    const w = Math.min(iw, ih * ratio) / zoom.value, h = w / ratio, clamp = (v, half) => Math.min(1 - half, Math.max(half, v));
    cx = clamp(cx, w / iw / 2); cy = clamp(cy, h / ih / 2); return { w, h, x: cx * iw - w / 2, y: cy * ih - h / 2 };
  };
  const draw = () => { frame.style.aspectRatio = String(ratio); frame.style.maxWidth = `min(100%, calc(50dvh * ${ratio}))`; const c = crop(), pct = v => v * 100 + '%'; Object.assign(img.style, { width: pct(iw / c.w), height: pct(ih / c.h), left: pct(-c.x / c.w), top: pct(-c.y / c.h) }); };
  const shift = (dx, dy) => { const c = crop(); cx += dx * c.w / iw; cy += dy * c.h / ih; draw(); };
  let last = null;
  frame.onpointerdown = e => { last = [e.clientX, e.clientY]; frame.setPointerCapture(e.pointerId); };
  frame.onpointermove = e => { if (!last) return; shift((last[0] - e.clientX) / frame.clientWidth, (last[1] - e.clientY) / frame.clientHeight); last = [e.clientX, e.clientY]; };
  frame.onpointerup = frame.onpointercancel = () => { last = null; };
  frame.onwheel = e => { e.preventDefault(); zoom.value = +zoom.value - Math.sign(e.deltaY) * .1; draw(); };
  frame.onkeydown = e => { const d = { ArrowLeft: [-.03, 0], ArrowRight: [.03, 0], ArrowUp: [0, -.03], ArrowDown: [0, .03] }[e.key]; if (d) { e.preventDefault(); shift(...d); } };
  zoom.oninput = draw; draw();
  const shapes = !fixed && el('div', { class: 'ratios', role: 'group', 'aria-label': 'Shape' }, Object.keys(RATIOS).map(k => el('button', { type: 'button', class: 'btn sm', 'aria-pressed': String(k === first), onclick: e => { ratio = RATIOS[k]; shapes.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.target))); draw(); } }, k)));
  return new Promise(resolve => {
    const dlg = el('dialog', { class: 'crop', 'aria-label': `Position ${label.toLowerCase()}` });
    const done = v => { if (dlg.open) dlg.close(); dlg.remove(); URL.revokeObjectURL(url); resolve(v); };
    const use = async area => { try { done(await render(img, area, widths, file.name)); } catch (e) { note.textContent = e.message; } };
    const b = (text, onclick, cls = 'btn sm') => el('button', { type: 'button', class: cls, onclick }, text);
    dlg.append(el('h3', {}, `Position ${label.toLowerCase()}`), ...[shapes].filter(Boolean), frame, el('div', { class: 'field' }, el('label', { for: 'cropZoom' }, 'Zoom'), zoom), note, el('div', { class: 'actions' }, b('Use crop', () => use(crop()), 'btn p sm'), b('Use whole photo', () => use({ x: 0, y: 0, w: iw, h: ih })), b('Cancel', () => done(null))));
    dlg.addEventListener('cancel', e => { e.preventDefault(); e.stopPropagation(); done(null); });
    document.body.append(dlg); dlg.showModal(); frame.focus();
  });
}
