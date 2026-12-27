export const $ = id => document.getElementById(id);
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
export const safeUrl = u => typeof u === 'string' && /^(https:\/\/|\/api\/media\/file\/[0-9a-f-]{36}$)/i.test(u);

// el('a', { class: 'btn', href }, 'text', child…). Text always goes through textContent, never HTML.
export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter(c => c !== undefined && c !== null && c !== false && c !== ''));
  return e;
}
export function extLink(label, url, cls = 'btn') {
  return safeUrl(url) ? el('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, label) : null;
}
export const downloadUrl = url => url.startsWith('/api/media/file/') ? url + '?download=1' : url;

export class ApiError extends Error { constructor(message, data = {}, status = 0) { super(message); this.code = data.code; this.field = data.field; this.status = status; } }

// The only place responses are parsed. A page that is not JSON becomes a readable message instead of "Unexpected token".
export async function readJson(status, contentType, text) {
  let data = null;
  if ((contentType || '').includes('json')) { try { data = JSON.parse(text); } catch { /* handled below */ } }
  if (data && status >= 200 && status < 300) return data;
  if (data && data.error) throw new ApiError(data.error, data, status);
  if (status === 404) throw new ApiError('The server does not recognise this request. The site may need to be redeployed.', {}, status);
  if (status === 413) throw new ApiError('The file or text is too large for the server.', {}, status);
  throw new ApiError(`The server gave an unexpected answer (status ${status}). Nothing was confirmed as saved. Please try again.`, {}, status);
}
let csrf = null;
export const setCsrf = t => { csrf = t; };
export const getCsrf = () => csrf;
// Reading is safe to repeat, so a read that gets no answer in time is tried again on its own. Writes are never repeated:
// the first one may have been saved. Uploads have their own progress and do not pass through here.
const READ_TRIES = [6000, 9000, 15000], WRITE_LIMIT = 45000;
export async function api(url, method = 'GET', body) {
  if (method !== 'GET') return request(url, method, body, WRITE_LIMIT);
  for (let i = 0; ; i++) try { return await request(url, method, undefined, READ_TRIES[i]); } catch (e) { if (e.status !== 0 || i === READ_TRIES.length - 1) throw e; }
}
async function request(url, method, body, limit) {
  let r, text; const stop = new AbortController(), timer = setTimeout(() => stop.abort(), limit);
  try {
    r = await fetch(url, { method, signal: stop.signal, credentials: 'same-origin', cache: 'no-store', headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    text = await r.text();
  } catch { throw new ApiError(!stop.signal.aborted ? 'Cannot reach the server. Check your internet connection and try again.' : method === 'GET' ? 'The server did not answer in time. Please try again.' : 'The server did not answer in time, so it is not confirmed that this was saved. Check before trying again.'); } finally { clearTimeout(timer); }
  return readJson(r.status, r.headers.get('content-type'), text);
}
// "2026-03-01" -> "1 March 2026", "2026-03" -> "March 2026"; anything else is shown as written.
export function formatDate(v) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v || ''); if (!m) return v || '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1))); if (isNaN(d)) return v;
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'long', ...(m[3] ? { day: 'numeric' } : {}) });
}
export const formatRange = (a, b) => [a, b].filter(Boolean).map(formatDate).join(' – ');

// Calls draw(time) at up to `fps` only while the element is on screen and the tab is visible.
export function animateWhileVisible(element, draw, fps = 30) {
  let raf = 0, visible = false, last = 0;
  const loop = t => { raf = requestAnimationFrame(loop); if (t - last >= 1000 / fps - 2) { last = t; draw(t); } };
  const update = () => {
    const run = visible && !document.hidden && !reducedMotion.matches;
    if (run && !raf) raf = requestAnimationFrame(loop);
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (!run && reducedMotion.matches) draw(0);
  };
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; update(); }, { rootMargin: '50px' }).observe(element);
  document.addEventListener('visibilitychange', update); reducedMotion.addEventListener('change', update);
}
