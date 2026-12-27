import { $, el, api, extLink, safeUrl, downloadUrl, formatDate, formatRange, reducedMotion } from './js/util.js';
import { initNeural } from './js/neural.js';
import { initLlm } from './js/llm.js';
import { renderCertificates } from './js/carousel.js';
import { lazyPreview, openViewer } from './js/viewer.js';

/* ---------- Introduction ---------- */
const intro = $('intro'), cv = $('pt'), cx = cv.getContext('2d'), ip = $('ip');
ip.parentNode.style.setProperty('--cut', `url(${ip.src})`);
let timer, raf, P = [];
function introName(name) {
  let k = 0; const words = name.trim().split(/\s+/), lines = words.length > 1 ? [words[0], words.slice(1).join(' ')] : [name, ''];
  $('nm').setAttribute('aria-label', name);
  $('nm').replaceChildren(...lines.map((w, i) => el('span', { class: 'n' + (i + 1), 'aria-hidden': 'true' }, [...w.toUpperCase()].map(ch => el('span', { style: { 'animation-delay': `${4.5 + k++ * .05}s` } }, ch === ' ' ? '\u00a0' : ch)))));
}
introName('Chandra Prakash');
function seed() { cv.width = innerWidth; cv.height = innerHeight; P = Array.from({ length: reducedMotion.matches ? 0 : 90 }, () => ({ a: Math.random() * 6.28, r: Math.random(), s: .002 + Math.random() * .004 })); }
function draw() {
  cx.clearRect(0, 0, cv.width, cv.height); const x0 = cv.width * .62, y0 = cv.height * .45;
  for (const p of P) { p.r += p.s * (1 + p.r * 3); if (p.r > 1.2) p.r = 0; const d = p.r * Math.max(cv.width, cv.height) * .7; cx.fillStyle = `rgba(255,${45 + p.r * 60 | 0},45,${Math.min(p.r * 1.5, .8)})`; cx.fillRect(x0 + Math.cos(p.a) * d, y0 + Math.sin(p.a) * d, 1 + p.r * 2.5, 1 + p.r * 2.5); }
  raf = requestAnimationFrame(draw);
}
function end() { clearTimeout(timer); cancelAnimationFrame(raf); intro.classList.add('out'); }
function play() { scrollTo(0, 0); intro.classList.remove('out', 'run'); void intro.offsetWidth; seed(); intro.classList.add('run'); cancelAnimationFrame(raf); if (!reducedMotion.matches) draw(); clearTimeout(timer); timer = setTimeout(end, 7200); }
(function boot() {
  const go = () => { if (document.hidden) return document.addEventListener('visibilitychange', go, { once: true }); requestAnimationFrame(() => requestAnimationFrame(() => { if (!intro.classList.contains('out')) play(); })); };
  Promise.race([ip.decode(), new Promise(r => setTimeout(r, 1200))]).catch(() => {}).then(go);
})();
addEventListener('pageshow', e => { if (e.persisted) play(); });
$('skip').onclick = end; $('rp').onclick = play;
addEventListener('keydown', e => { if (e.key === 'Escape' && !intro.classList.contains('out')) end(); });
const figure = document.querySelector('.figure'), tilt = document.querySelector('.tilt');
if (!reducedMotion.matches) addEventListener('pointermove', e => {
  const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
  figure.style.setProperty('--px', `${x * -16}px`); tilt.style.setProperty('--ry', `${x * 8}deg`); tilt.style.setProperty('--rx', `${-y * 5}deg`);
}, { passive: true });

/* ---------- Navigation ---------- */
const nav = $('nav'), links = [...document.querySelectorAll('#navLinks a')], menu = $('menu');
addEventListener('scroll', () => nav.classList.toggle('s', scrollY > 40), { passive: true });
const toggleMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); };
menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
$('navLinks').onclick = () => toggleMenu(false);
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { toggleMenu(false); menu.focus(); } });
document.addEventListener('click', e => { if (!nav.contains(e.target)) toggleMenu(false); });
const spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.hash === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main > *').forEach(s => spy.observe(s));
// Sections without published content are left out, together with their menu entry.
function showSection(id, visible) { $(id).hidden = !visible; const a = links.find(x => x.hash === '#' + id); if (a) a.hidden = !visible; return visible; }
const reveal = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('section.c').forEach(s => reveal.observe(s));

/* ---------- Public content ---------- */
const lines = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);
const actions = (...items) => { const a = items.filter(Boolean); return a.length ? el('div', { class: 'actions' }, a) : null; };
const entry = (title, sub, when, text, link) => el('li', {}, when && el('p', { class: 'when' }, when), el('div', { class: 'entry' }, el('h3', {}, title), sub && el('p', { class: 'meta' }, sub), text && el('p', { class: 'desc' }, text), actions(link)));

function projectCard(p) {
  const images = [p.thumbnail, ...lines(p.images)].filter((u, i, all) => safeUrl(u) && all.indexOf(u) === i), docs = images.map((url, i) => ({ url, title: p.title, meta: images.length > 1 ? `Image ${i + 1}` : '' }));
  const card = el('article', { class: 'project' },
    images.length > 0 && el('button', { type: 'button', class: 'shot', 'aria-label': `Open images of ${p.title}`, onclick: () => openViewer(docs, 0) }, el('img', { src: images[0], alt: '', loading: 'lazy' }), images.length > 1 && el('span', { class: 'shots' }, `${images.length} images`)),
    el('div', { class: 'project-body' }, el('h3', {}, p.title), p.description && el('p', { class: 'desc' }, p.description), p.technologies && el('ul', { class: 'tags', 'aria-label': 'Technologies' }, p.technologies.split(/[,\n]/).map(s => s.trim()).filter(Boolean).map(t => el('li', {}, t))),
      actions(extLink('Open project', p.link, 'btn p sm'), extLink('Demo', p.demo, 'btn sm'), extLink('Source code', p.repo, 'btn sm'))));
  if (matchMedia('(hover: hover)').matches && !reducedMotion.matches) {
    card.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(); card.style.setProperty('--rx', `${(.5 - (e.clientY - r.top) / r.height) * 5}deg`); card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 5}deg`); });
    card.addEventListener('pointerleave', () => { card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
  }
  return card;
}
// The meter appears only when the owner's own wording maps to a level.
function skillLevel(level) {
  const pc = /^(\d{1,3})\s*%$/.exec(level || ''); if (pc) return Math.min(5, Math.max(1, Math.round(pc[1] / 20)));
  return { beginner: 1, basic: 1, learning: 1, familiar: 2, elementary: 2, intermediate: 3, proficient: 4, advanced: 4, expert: 5 }[(level || '').trim().toLowerCase()] || 0;
}
function skillGroups(skills) {
  const groups = Map.groupBy ? Map.groupBy(skills, s => s.category || 'Skills') : skills.reduce((m, s) => { const k = s.category || 'Skills'; m.set(k, [...(m.get(k) || []), s]); return m; }, new Map());
  return [...groups].map(([name, items]) => el('div', { class: 'skill-group' }, el('h3', {}, name), el('ul', {}, items.map(s => { const n = skillLevel(s.level); return el('li', {}, el('span', { class: 'skill-name' }, s.name), s.level && el('span', { class: 'meta' }, s.level), n > 0 && el('span', { class: 'meter', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => el('i', { class: i < n ? 'on' : '' })))); }))));
}
function renderIntro(text) {
  const paras = String(text || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean).map(t => el('p', {}, t)); if (!paras.length) return;
  $('introText').replaceChildren(...paras.slice(0, 2), ...(paras.length > 2 ? [el('details', {}, el('summary', {}, 'Read my full story'), ...paras.slice(2))] : []));
}
let contactEmail = 'chandraprakashcp2007@gmail.com';
export function renderPublic(c) {
  const name = (c.fullName || '').trim() || 'Chandra Prakash', words = name.split(/\s+/);
  document.querySelectorAll('[data-f]').forEach(e => { const v = c[e.dataset.f]; if (typeof v === 'string') { e.textContent = v; e.hidden = !v.trim(); } });
  $('heroName').textContent = words.join('\n').toUpperCase(); $('aboutName').textContent = $('footName').textContent = name; if (!intro.classList.contains('run')) introName(name);
  const photo = safeUrl(c.photoUrl) ? c.photoUrl : 'assets/portrait.webp';
  if ($('hp').getAttribute('src') !== photo) { $('hp').src = photo; ip.src = photo; ip.parentNode.style.setProperty('--cut', `url("${photo}")`); }
  $('hp').alt = `Portrait of ${name}`;
  $('heroHeadline').textContent = c.headline || ''; $('heroHeadline').hidden = !c.headline;
  renderIntro(c.intro);
  $('focusAreas').replaceChildren(...lines(c.focusAreas).map(l => { const i = l.indexOf(':'), items = l.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean); return el('div', {}, i > 0 && el('dt', {}, l.slice(0, i)), items.map(x => el('dd', {}, x))); }));

  $('heroProjects').hidden = !showSection('projects', c.projects?.length > 0); $('projectsList').replaceChildren(...(c.projects || []).map(projectCard));
  if (showSection('certs', c.certificates?.length > 0)) renderCertificates(c.certificates);
  showSection('intern', c.internships?.length > 0); $('internshipsList').replaceChildren(...(c.internships || []).map(x => entry(x.role, x.company, formatRange(x.startDate, x.endDate), x.description, extLink('Organization', x.link, 'btn sm'))));
  showSection('skills', c.skills?.length > 0); $('skillsList').replaceChildren(...skillGroups(c.skills || []));
  // Until education entries are added, show the degree already stated in the profile.
  const edu = c.education?.length ? c.education : c.institution ? [{ institution: c.institution, degree: 'Bachelor of Engineering', field: c.department }] : [];
  showSection('edu', edu.length > 0); $('educationList').replaceChildren(...edu.map(x => entry(x.institution, [x.degree, x.field].filter(Boolean).join(' · '), formatRange(x.startDate, x.endDate), x.description)));
  showSection('achievements', c.achievements?.length > 0); $('achievementsList').replaceChildren(...(c.achievements || []).map(x => entry(x.title, x.issuer, formatDate(x.date), x.description, extLink('More details', x.link, 'btn sm'))));

  const resume = c.resume && safeUrl(c.resume.url) ? c.resume : null; showSection('resume', !!resume); $('resumeButton').hidden = !resume;
  if (resume) {
    const doc = { url: resume.url, mimeType: resume.mimeType || 'application/pdf', title: c.resumeTitle || `${name} — Resume`, meta: c.resumeUpdated ? `Updated ${formatDate(c.resumeUpdated)}` : '' };
    $('resumeTitle').textContent = doc.title; $('resumeMeta').textContent = doc.meta; $('resumeSummary').textContent = c.resumeSummary || '';
    $('resumeActions').replaceChildren(el('a', { class: 'btn p', href: downloadUrl(resume.url), download: '' }, 'Download PDF'), el('button', { type: 'button', class: 'btn', onclick: () => openViewer([doc]) }, 'Preview'));
    lazyPreview($('resumePreview'), doc, { alt: doc.title, width: 640 });
  }
  if (typeof c.email === 'string') contactEmail = c.email;
  const contact = [['Email', contactEmail && el('a', { href: 'mailto:' + contactEmail }, contactEmail)], ['Phone', c.phone && el('a', { href: 'tel:' + c.phone.replace(/[^\d+]/g, '') }, c.phone)], ['Location', c.location]];
  $('contactList').replaceChildren(...contact.filter(([, v]) => v).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
  const social = [['GitHub', c.github], ['LinkedIn', c.linkedin], ...(c.socialLinks || []).map(s => [s.label, s.url])];
  if (safeUrl(c.website) && new URL(c.website).host !== location.host) social.splice(2, 0, ['Website', c.website]);
  $('soc').replaceChildren(...social.map(([label, url]) => extLink(label, url, 'soc')).filter(Boolean));
  $('heroGithub').replaceChildren(...[extLink('GitHub', c.github)].filter(Boolean));
}
export const refreshPublic = () => api('/api/content').then(renderPublic);
refreshPublic().catch(e => console.warn('Content could not be loaded:', e.message));

/* ---------- Contact ---------- */
$('cf').onsubmit = async e => {
  e.preventDefault(); const form = e.target, status = $('cfStatus'), button = $('cfSend'), data = Object.fromEntries(new FormData(form));
  const say = (text, kind, mail) => { status.className = 'form-status ' + kind; status.replaceChildren(text, ...(mail && contactEmail ? [' ', el('a', { href: `mailto:${contactEmail}?subject=${encodeURIComponent('Portfolio message from ' + data.name)}&body=${encodeURIComponent(data.message)}` }, 'Open in your email app')] : [])); };
  form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
  const bad = [...form.elements].find(i => i.willValidate && !i.checkValidity());
  if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); return say(bad.name === 'email' && bad.value ? 'Enter a valid email address.' : `Please fill in your ${bad.name}.`, 'error'); }
  button.disabled = true; say('Sending…', '');
  try { await api('/api/contact', 'POST', data); form.reset(); say('Message sent. Thank you, I will reply by email.', 'ok'); }
  catch (x) { const f = x.field && form.elements[x.field]; if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); } say(x.message, 'error', !x.field); }
  finally { button.disabled = false; }
};

/* ---------- Owner Studio (loaded on demand) ---------- */
$('lk').onclick = async () => {
  try { (await import('./js/studio.js')).openStudio(refreshPublic); }
  catch (e) { console.error(e); $('lmsg').textContent = 'Owner Studio could not be loaded. Reload the page and try again.'; if (!$('dlg').open) $('dlg').showModal(); }
};
initNeural(); initLlm();
