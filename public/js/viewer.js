// Document previews (image or PDF) and the full-size viewer shared by certificates and the resume.
import { $, el, extLink, downloadUrl, safeUrl } from './util.js';
import { openPdf, renderPage } from './pdf.js';

const kind = d => /^application\/pdf/.test(d.mimeType || '') || /\.pdf(?:[?#]|$)/i.test(d.url || '') ? 'pdf' : 'image';
const isOwn = url => url.startsWith('/api/media/file/') || url.startsWith('blob:');

function loadImage(src, alt) {
  return new Promise((ok, no) => { const img = el('img', { alt }); img.onload = () => ok(img); img.onerror = () => no(Error('The image could not be loaded.')); img.src = src; });
}
// Fills `box` with a preview. doc: { url, mimeType?, file? }
export async function showPreview(box, doc, { alt = 'Preview', pages = 1, width } = {}) {
  const token = box.previewToken = {}, current = () => box.previewToken === token;
  box.replaceChildren(el('div', { class: 'skeleton', role: 'status' }, el('span', { class: 'vh' }, 'Loading preview')));
  let pdf;
  try {
    if (kind(doc) === 'image') { const img = await loadImage(doc.url, alt); if (current()) box.replaceChildren(img); return; }
    if (!doc.file && !isOwn(doc.url)) { box.replaceChildren(el('p', { class: 'preview-note' }, 'This PDF is hosted on another site.'), extLink('Open the PDF', doc.url)); return; }
    pdf = await openPdf(doc.file || doc.url);
    const count = Math.min(pdf.numPages, pages), w = width || box.clientWidth || 600;
    for (let i = 1; i <= count && current(); i++) {
      const canvas = await renderPage(pdf, i, w); if (!current()) return;
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', count > 1 ? `${alt}, page ${i} of ${pdf.numPages}` : alt);
      if (i === 1) box.replaceChildren(canvas); else box.append(canvas);
    }
    if (current() && pages > 1 && pdf.numPages > count) box.append(el('p', { class: 'preview-note' }, `Showing ${count} of ${pdf.numPages} pages. Download the file to see the rest.`));
  } catch (e) {
    console.warn('Preview failed:', e.message);
    if (current()) box.replaceChildren(el('div', { class: 'preview-error', role: 'alert' }, el('p', {}, 'The preview could not be loaded.'), el('button', { type: 'button', class: 'btn sm', onclick: ev => { ev.stopPropagation(); showPreview(box, doc, { alt, pages, width }); } }, 'Try again')));
  } finally { pdf?.loadingTask?.destroy?.(); }
}
// Renders a card preview only when it is about to scroll into view.
export function lazyPreview(box, doc, options) {
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); showPreview(box, doc, options); } }, { rootMargin: '300px' });
  io.observe(box);
}

const dlg = $('viewer'), body = $('viewerBody'); let list = [], index = 0;
function show(i) {
  index = (i + list.length) % list.length; const d = list[index];
  $('viewerTitle').textContent = d.title; $('viewerMeta').textContent = d.meta || '';
  $('viewerCount').textContent = list.length > 1 ? `${index + 1} of ${list.length}` : '';
  $('viewerPrev').hidden = $('viewerNext').hidden = list.length < 2;
  $('viewerActions').replaceChildren(...[
    safeUrl(d.url) && el('a', { class: 'btn p sm', href: downloadUrl(d.url), download: '', rel: 'noopener', ...(isOwn(d.url) ? {} : { target: '_blank' }) }, kind(d) === 'pdf' ? 'Download PDF' : 'Download'),
    extLink('Verify credential', d.verify, 'btn sm')].filter(Boolean));
  body.scrollTop = 0; showPreview(body, d, { alt: d.title, pages: 12, width: Math.min(innerWidth - 48, 1000) });
}
export function openViewer(docs, i = 0) { list = docs; if (!dlg.open) dlg.showModal(); show(i); }
$('viewerPrev').onclick = () => show(index - 1); $('viewerNext').onclick = () => show(index + 1); $('viewerClose').onclick = () => dlg.close();
dlg.addEventListener('close', () => { body.previewToken = null; body.replaceChildren(); });
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
dlg.addEventListener('keydown', e => { if (list.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); show(index + (e.key === 'ArrowRight' ? 1 : -1)); } });
let startX = null;
body.addEventListener('pointerdown', e => { startX = e.pointerType === 'touch' ? e.clientX : null; });
body.addEventListener('pointerup', e => { if (startX !== null && list.length > 1 && Math.abs(e.clientX - startX) > 70) show(index + (e.clientX < startX ? 1 : -1)); startX = null; });
