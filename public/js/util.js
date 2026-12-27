export const $ = id => document.getElementById(id);
export const newId = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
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
// A read that gets no answer in time is tried again on its own, at most twice. Writes are not, because the first one may have
// been saved; the exception is a write marked "again", which the server recognises as the same one (contact submissions).
// Browsers reuse one connection per site, and when that connection dies every request on it hangs. "open" requests need no
// sign-in, so their repeats go out without cookies, which makes the browser open a new connection.
const TRIES = [6000, 9000, 15000], WRITE_LIMIT = 45000;
export async function api(url, method = 'GET', body, { open = false, again = method === 'GET', onRetry } = {}) {
  if (!again) return request(url, method, body, WRITE_LIMIT);
  for (let i = 0; ; i++) try { return await request(url, method, body, TRIES[i], open && i % 2 ? 'omit' : 'same-origin'); } catch (e) { if (e.status !== 0 || i === TRIES.length - 1) throw e; onRetry?.(); }
}
async function request(url, method, body, limit, credentials = 'same-origin') {
  let r, text; const stop = new AbortController(), timer = setTimeout(() => stop.abort(), limit);
  try {
    r = await fetch(url, { method, signal: stop.signal, credentials, cache: 'no-store', headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    text = await r.text();
  } catch { throw new ApiError(!stop.signal.aborted ? 'Cannot reach the server. Check your internet connection and try again.' : method === 'GET' || url === '/api/contact' ? 'The server did not answer in time. Please try again.' : 'The server did not answer in time, so it is not confirmed that this was saved. Check before trying again.'); } finally { clearTimeout(timer); }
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
