// Unread messages for the signed-in owner: badge on the lock, count in the tab title and a short notice. Visitors never trigger a request.
import { $, el, api } from './util.js';
const FLAG = 'cp-owner', title = document.title, listeners = new Set();
let count = null, timer = 0;
const flag = v => { try { if (v === undefined) return localStorage.getItem(FLAG) === '1'; if (v) localStorage.setItem(FLAG, '1'); else localStorage.removeItem(FLAG); } catch { /* storage blocked: the badge then works only while Owner Studio is open */ } return false; };
export function toast(text, action) {
  const t = el('div', { class: 'toast', role: 'status' }, el('span', {}, text), action && el('button', { type: 'button', class: 'btn sm', onclick: () => { t.remove(); action[1](); } }, action[0]), el('button', { type: 'button', class: 'toast-x', 'aria-label': 'Dismiss', onclick: () => t.remove() }, '✕'));
  document.querySelectorAll('.toast').forEach(x => x.remove()); ($('dlg').open ? $('dlg') : document.body).append(t); setTimeout(() => t.remove(), 12000);
}
export const unreadCount = () => count || 0;
export const onUnread = fn => listeners.add(fn);
export function setUnread(n, openInbox) {
  if (openInbox && count !== null && n > count) toast(n - count === 1 ? 'New message in your inbox' : `${n - count} new messages in your inbox`, ['Open inbox', openInbox]);
  count = n; const b = $('lkBadge'); b.hidden = !n; $('lk').classList.toggle('unread', !!n); b.textContent = n > 99 ? '99+' : String(n || ''); document.title = n ? `(${n}) ${title}` : title;
  $('lk').setAttribute('aria-label', n ? `Owner Studio, ${n} unread ${n === 1 ? 'message' : 'messages'}` : 'Owner login'); listeners.forEach(fn => fn(n));
}
export function stopWatch() { $('lk').classList.remove('authed'); clearInterval(timer); timer = 0; flag(false); count = null; setUnread(0); count = null; }
export function startWatch(openInbox) {
  if (timer) return; flag(true); $('lk').classList.add('authed');
  const check = async () => { if (document.hidden) return; try { setUnread((await api('/api/messages/unread')).unread, openInbox); } catch (e) { if (e.status === 401) stopWatch(); else console.warn('Unread count unavailable:', e.message); } };
  timer = setInterval(check, 30000); document.addEventListener('visibilitychange', () => { if (timer) check(); }); check();
}
export const wasSignedIn = () => flag();
