// PDF pages drawn to canvas with the locally hosted pdf.js. Loaded only when a PDF has to be shown.
let lib;
const BASE = '/vendor/pdfjs/';
function load() {
  return lib ||= import(BASE + 'pdf.min.js').then(m => { m.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js'; return m; }).catch(e => { lib = null; throw e; });
}
// source: a URL or a File chosen by the owner.
export async function openPdf(source) {
  const pdfjs = await load();
  const data = source instanceof Blob ? await source.arrayBuffer() : await fetch(source).then(r => { if (!r.ok) throw Error('The file could not be loaded.'); return r.arrayBuffer(); });
  return pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false, wasmUrl: BASE + 'wasm/', standardFontDataUrl: BASE + 'standard_fonts/' }).promise;
}
export async function renderPage(doc, number, width) {
  const page = await doc.getPage(number), base = page.getViewport({ scale: 1 });
  const ratio = Math.min(devicePixelRatio || 1, 2), viewport = page.getViewport({ scale: Math.min(width * ratio / base.width, 4096 / Math.max(base.width, base.height)) });
  const canvas = document.createElement('canvas'); canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise; page.cleanup();
  return canvas;
}
