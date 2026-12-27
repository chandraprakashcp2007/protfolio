// Cards, timeline entries and empty states of the public page.
import { el, extLink, safeUrl, formatDate, formatRange, reducedMotion } from './util.js';
import { openViewer } from './viewer.js';
import { icon, platformOf } from './icons.js';

export const lines = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);
export const actions = (...items) => { const a = items.filter(Boolean); return a.length ? el('div', { class: 'actions' }, a) : null; };
const tags = (v, label) => { const t = String(v || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean); return t.length ? el('ul', { class: 'tags', 'aria-label': label }, t.map(x => el('li', {}, x))) : null; };
export const entry = (title, sub, when, text, link) => el('li', {}, when && el('p', { class: 'when' }, when), el('div', { class: 'entry' }, el('h3', {}, title), sub && el('p', { class: 'meta' }, sub), text && el('p', { class: 'desc' }, text), actions(link)));

const DRAWINGS = {
  project: 'M10 18h100v64H10zM10 32h100M18 25h.1M25 25h.1M32 25h.1M44 48 32 57l12 9M76 48l12 9-12 9M66 44 54 70',
  certificate: 'M8 16h104v60H72M50 76H8V16M24 32h52M24 44h34M24 56h18M61 58a10 10 0 1 0 .1 0M55 76v18l6-5 6 5V76',
  internship: 'M14 88V30h42v58M56 46h44v42M6 88h108M26 42h6M38 42h6M26 56h6M38 56h6M26 70h6M38 70h6M68 60h6M82 60h6M68 74h6M82 74h6M28 30V18h14v12',
  resume: 'M28 8h46l20 20v66H28zM74 8v20h20M40 26a7 7 0 1 0 .1 0M54 36h10M40 54h40M40 65h40M40 76h26'
};
export function emptyState(kind, title, text, action) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 120 100'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', DRAWINGS[kind]); p.setAttribute('pathLength', '100'); svg.append(p);
  return el('div', { class: 'slot' }, el('div', { class: 'slot-art' }, svg), el('div', { class: 'slot-text' }, el('h3', {}, title), el('p', {}, text), actions(action)));
}

export function projectCard(p) {
  const images = [p.thumbnail, ...lines(p.images)].filter((u, i, all) => safeUrl(u) && all.indexOf(u) === i), docs = images.map((url, i) => ({ url, title: p.title, meta: images.length > 1 ? `Image ${i + 1}` : '' }));
  const facts = [p.category, p.status, formatRange(p.startDate, p.endDate)].filter(Boolean).join(' · '), stack = ['languages', 'frameworks', 'libraries', 'aiTools', 'databases', 'cloud', 'technologies'].map(k => p[k]).filter(Boolean).join(',');
  const card = el('article', { class: 'project glow', id: 'project-' + p.id },
    images.length > 0 && el('button', { type: 'button', class: 'shot', 'aria-label': `Open images of ${p.title}`, onclick: () => openViewer(docs, 0) }, el('img', { src: images[0], srcset: p.thumbnailSet || undefined, sizes: p.thumbnailSet ? '(max-width: 760px) 92vw, 640px' : undefined, alt: '', loading: 'lazy' }), images.length > 1 && el('span', { class: 'shots' }, `${images.length} images`)),
    el('div', { class: 'project-body' }, el('div', {}, el('h3', {}, p.title), (facts || p.featured) && el('p', { class: 'meta facts' }, p.featured && el('b', { class: 'featured' }, 'Featured'), facts)), (p.summary || p.description) && el('p', { class: 'desc' }, p.summary || p.description), p.summary && p.description && el('details', { class: 'more' }, el('summary', {}, 'Read more'), el('p', { class: 'desc' }, p.description)), tags(stack, 'Technologies'),
      actions(extLink('Live demo', p.demo, 'btn p sm'), extLink('Open project', p.link, 'btn sm'), extLink('Source code', p.repo, 'btn sm'))));
  if (matchMedia('(hover: hover)').matches && !reducedMotion.matches) {
    card.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(); card.style.setProperty('--rx', `${(.5 - (e.clientY - r.top) / r.height) * 5}deg`); card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 5}deg`); });
    card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
  }
  return card;
}
export function internshipEntry(x) {
  const doc = safeUrl(x.documentUrl) && { url: x.documentUrl, mimeType: x.document?.mimeType, title: x.title || x.role, meta: x.company, verify: x.credentialUrl };
  return el('li', {}, el('p', { class: 'when' }, x.current ? [formatDate(x.startDate), 'Present'].filter(Boolean).join(' – ') : formatRange(x.startDate, x.endDate)),
    el('div', { class: 'entry' }, el('div', { class: 'entry-head' }, safeUrl(x.logo) && el('img', { class: 'org-logo', src: x.logo, alt: x.company ? `${x.company} logo` : '', loading: 'lazy', width: 64, height: 64 }), el('div', {}, el('h3', {}, x.role), (x.title || x.company) && el('p', { class: 'meta' }, [x.title, x.company].filter(Boolean).join(' · ')))),
      x.description && el('p', { class: 'desc' }, x.description), tags(x.skills, 'Skills used'),
      actions(doc && el('button', { type: 'button', class: 'btn sm', onclick: () => openViewer([doc]) }, 'View certificate'), extLink('Verify', x.credentialUrl, 'btn sm'), extLink('Organization', x.link, 'btn sm'))));
}
export const awardCard = x => el('li', { class: 'award glow' }, el('h3', {}, x.title), el('p', { class: 'meta' }, [x.issuer, formatDate(x.date)].filter(Boolean).join(' · ')), x.description && el('p', { class: 'desc' }, x.description), actions(extLink('More details', x.link, 'btn sm')));

export const PLATFORMS = { linkedin: 'LinkedIn', github: 'GitHub', leetcode: 'LeetCode', geeksforgeeks: 'GeeksforGeeks', website: 'Personal website' };
// Five standing places plus the owner's own links. A published link takes its platform's place; otherwise the address in the profile is used.
export function linkList(c) {
  const found = {}, extra = [];
  for (const s of c.socialLinks || []) {
    if (!safeUrl(s.url)) continue;
    const seen = platformOf(s.url), slot = PLATFORMS[s.platform] ? s.platform : s.platform !== 'other' && seen !== 'website' && PLATFORMS[seen] ? seen : null;
    const link = { name: slot || seen, icon: s.icon, label: s.label, url: s.url }; if (slot && !found[slot]) found[slot] = link; else extra.push(link);
  }
  for (const k of ['linkedin', 'github', 'website']) if (!found[k] && safeUrl(c[k])) found[k] = { name: k, label: PLATFORMS[k], url: c[k], here: new URL(c[k]).host === location.host };
  return [...Object.keys(PLATFORMS).map(k => found[k] || { name: k, label: PLATFORMS[k] }), ...extra];
}
export function linkCard({ name, icon: chosen, label, url, here }) {
  const where = url && (() => { const u = new URL(url); return (u.host.replace(/^www\./, '') + u.pathname).replace(/\/$/, ''); })();
  const inside = [el('span', { class: 'link-icon' }, icon(chosen || name)), el('span', { class: 'link-text' }, el('strong', {}, label), el('small', {}, here ? 'You are on it now' : where || 'Not linked yet'))];
  return el('li', {}, url && here ? el('div', { class: 'link-card' }, inside) : url ? el('a', { class: 'link-card glow', href: url, target: '_blank', rel: 'noopener noreferrer' }, inside) : el('div', { class: 'link-card off' }, inside));
}
