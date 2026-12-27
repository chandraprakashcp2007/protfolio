import { newId, $, el, api, extLink, safeUrl, downloadUrl, formatDate, formatRange, reducedMotion } from './js/util.js';
import { initNeural } from './js/neural.js';
import { initLlm } from './js/llm.js';
import { initChip, skillBoard, skillGroupsFrom } from './js/chip.js';
import { renderCertificates } from './js/carousel.js';
import { lazyPreview, openViewer } from './js/viewer.js';
import { lines, entry, emptyState, projectCard, internshipEntry, awardCard, linkList, linkCard } from './js/sections.js';
import { startWatch, wasSignedIn } from './js/unread.js';
import { initCursor } from './js/cursor.js';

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
let ticking = false;
const onScroll = () => { ticking = false; nav.classList.toggle('s', scrollY > 40); $('toTop').classList.toggle('show', scrollY > 900); $('progress').style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`; };
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
const toggleMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); };
menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
$('navLinks').onclick = () => toggleMenu(false);
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { toggleMenu(false); menu.focus(); } });
document.addEventListener('click', e => { if (!nav.contains(e.target)) toggleMenu(false); });
const spy = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && e.target.id) document.querySelectorAll('#navLinks a,#dots a').forEach(a => a.classList.toggle('on', a.hash === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('main > *').forEach(s => spy.observe(s));
// Sections without published content are left out, together with their menu entry.
function showSection(id, visible) { $(id).hidden = !visible; const a = links.find(x => x.hash === '#' + id); if (a) a.hidden = !visible; return visible; }
const buildDots = () => $('dots').replaceChildren(...links.filter(a => !a.hidden).map(a => el('a', { href: a.hash, tabindex: '-1', class: a.classList.contains('on') ? 'on' : '' }, el('span', {}, a.textContent))));
const reveal = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('section.c').forEach(s => reveal.observe(s));

/* ---------- Public content ---------- */
function renderIntro(text) {
  const paras = String(text || '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean).map(t => el('p', {}, t)); if (!paras.length) return;
  $('introText').replaceChildren(...paras.slice(0, 3), ...(paras.length > 3 ? [el('details', {}, el('summary', {}, 'Read my full story'), ...paras.slice(3))] : []));
}
let contactEmail = 'chandraprakashcp2007@gmail.com';
export function renderPublic(c) {
  const name = (c.fullName || '').trim() || 'Chandra Prakash', words = name.split(/\s+/);
  document.querySelectorAll('[data-f]').forEach(e => { const v = c[e.dataset.f]; if (typeof v === 'string') { e.textContent = v; e.hidden = !v.trim(); } });
  $('heroName').textContent = words.join('\n').toUpperCase(); $('aboutName').textContent = $('footName').textContent = name; if (!intro.classList.contains('run')) introName(name);
  const photo = safeUrl(c.photoUrl) ? c.photoUrl : 'assets/portrait-hd.webp';
  if ($('hp').getAttribute('src') !== photo) {
    // An own photo keeps its shape: the frame follows the picture, so nothing is stretched or cut off.
    const hp = $('hp'), own = photo !== 'assets/portrait-hd.webp'; hp.onload = () => { figure.style.aspectRatio = own ? `${hp.naturalWidth}/${hp.naturalHeight}` : ''; };
    if (own ? c.photoSet : true) hp.srcset = own ? c.photoSet : 'assets/portrait-600.webp 600w, assets/portrait-hd.webp 1007w'; else hp.removeAttribute('srcset');
    hp.src = photo; ip.src = photo; $('hp').classList.toggle('custom', photo !== 'assets/portrait-hd.webp'); ip.parentNode.style.setProperty('--cut', `url("${photo}")`); }
  $('hp').alt = `Portrait of ${name}`;
  $('heroHeadline').textContent = c.headline || ''; $('heroHeadline').hidden = !c.headline;
  renderIntro(c.intro);
  // The owner's skills are shown as chips. Until some are published, the focus areas from the profile fill the same board, without levels.
  const areas = lines(c.focusAreas).map(l => { const i = l.indexOf(':'); return [i > 0 ? l.slice(0, i) : 'Focus', l.slice(i + 1).split(',').map(s => s.trim()).filter(Boolean)]; }), hasSkills = c.skills?.length > 0;
  $('focusAreas').replaceChildren(...(hasSkills ? areas.map(([name, items]) => el('div', {}, el('dt', {}, name), items.map(x => el('dd', {}, x)))) : [])); $('focusAreas').hidden = !hasSkills || !areas.length;

  // One damaged record must not take the rest of the page down with it.
  const part = (id, fn) => { try { fn(); } catch (e) { console.error(`Section "${id}" could not be shown:`, e); const s = $(id); s.querySelector('.part-error')?.remove(); s.append(el('p', { class: 'part-error preview-note', role: 'alert' }, 'This section could not be shown. Please reload the page.')); } };
  // Fills a list, or shows the empty state in its place.
  const fill = (id, nodes, empty) => { const list = $(id); let slot = $(id + 'Empty'); if (!slot) { slot = el('div', { id: id + 'Empty' }); list.after(slot); } list.hidden = !nodes.length; slot.hidden = !!nodes.length; list.replaceChildren(...nodes); slot.replaceChildren(...(nodes.length ? [] : [empty])); };
  const links = linkList(c), git = links.find(l => l.name === 'github')?.url;
  document.querySelectorAll('.part-error').forEach(e => e.remove());
  part('projects', () => fill('projectsList', [...(c.projects || [])].sort((a, b) => !!b.featured - !!a.featured).map(projectCard), emptyState('project', 'No projects published yet', 'Finished builds will appear here with their images, tech stack and source code.', extLink('Browse my GitHub', git, 'btn sm'))));
  part('certs', () => { const certs = c.certificates || []; fill('certificatesList', certs.map(() => ''), emptyState('certificate', 'No certificates published yet', 'Each certificate will open full size here, with its credential ID and a link to verify it.')); renderCertificates(certs); });
  part('intern', () => fill('internshipsList', (c.internships || []).map(internshipEntry), emptyState('internship', 'No internships published yet', 'Roles, dates and the skills used in each one will be listed here.')));
  part('skills', () => { const groups = hasSkills ? skillGroupsFrom(c.skills) : areas.map(([name, items]) => [name, items.map(x => ({ name: x }))]); showSection('skills', groups.length > 0); $('skillsList').replaceChildren(...skillBoard(groups)); });
  // Until education entries are added, show the degree already stated in the profile.
  part('edu', () => { const edu = c.education?.length ? c.education : c.institution ? [{ institution: c.institution, degree: 'Bachelor of Engineering', field: c.department }] : []; showSection('edu', edu.length > 0); $('educationList').replaceChildren(...edu.map(x => entry(x.institution, [x.degree, x.field].filter(Boolean).join(' · '), formatRange(x.startDate, x.endDate), x.description))); });
  part('achievements', () => { showSection('achievements', c.achievements?.length > 0); $('achievementsList').replaceChildren(...(c.achievements || []).map(awardCard)); });
  part('resume', () => {
    const resume = c.resume && safeUrl(c.resume.url) ? c.resume : null, box = $('resumePreview'); $('resumeButton').hidden = !resume; box.classList.toggle('none', !resume); box.previewToken = null;
    if (!resume) { $('resumeTitle').textContent = $('resumeMeta').textContent = $('resumeSummary').textContent = ''; $('resumeActions').replaceChildren(); return box.replaceChildren(emptyState('resume', 'No resume published yet', 'The PDF will be readable here and ready to download.', el('a', { class: 'btn sm', href: '#contact' }, 'Ask for a copy'))); }
    const doc = { url: resume.url, mimeType: resume.mimeType || 'application/pdf', title: c.resumeTitle || `${name} — Resume`, meta: c.resumeUpdated ? `Updated ${formatDate(c.resumeUpdated)}` : '' };
    $('resumeTitle').textContent = doc.title; $('resumeMeta').textContent = doc.meta; $('resumeSummary').textContent = c.resumeSummary || '';
    $('resumeActions').replaceChildren(el('a', { class: 'btn p', href: downloadUrl(resume.url), download: '' }, 'Download PDF'), el('button', { type: 'button', class: 'btn', onclick: () => openViewer([doc]) }, 'Preview'));
    lazyPreview(box, doc, { alt: doc.title, width: 640 });
  });
  part('links', () => { $('linksList').replaceChildren(...links.map(linkCard)); $('soc').replaceChildren(...links.map(l => !l.here && extLink(l.label, l.url, 'soc')).filter(Boolean)); $('heroGithub').replaceChildren(...[extLink('GitHub', git)].filter(Boolean)); });
  const words2 = (id, v) => { if (typeof v === 'string') { $(id).textContent = v; $(id).hidden = !v; } };
  words2('heroTag', c.tagline); words2('contactHeading', c.contactHeading); words2('contactText', c.contactText); words2('footRole', c.footerRole);
  if (typeof c.heroFocus === 'string') { const f = c.heroFocus.split(',').map(x => x.trim()).filter(Boolean); $('heroFocus').hidden = !f.length; $('heroFocus').replaceChildren(...f.map(x => el('li', {}, x))); }
  if (typeof c.footerTagline === 'string') { const i = c.footerTagline.lastIndexOf(' ') + 1; $('footTag').hidden = !c.footerTagline; $('footTag').replaceChildren(c.footerTagline.slice(0, i), el('b', {}, c.footerTagline.slice(i))); }
  if (typeof c.email === 'string') contactEmail = c.email;
  const contact = [['Email', contactEmail && el('a', { href: 'mailto:' + contactEmail }, contactEmail)], ['Phone', c.phone && el('a', { href: 'tel:' + c.phone.replace(/[^\d+]/g, '') }, c.phone)], ['Location', c.location]];
  $('contactList').replaceChildren(...contact.filter(([, v]) => v).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))));
  buildDots();
}
export const refreshPublic = () => api('/api/content', 'GET', undefined, { open: true }).then(c => { renderPublic(c); $('loadNote').hidden = true; });
const firstLoad = () => refreshPublic().catch(e => { console.warn('Content could not be loaded:', e.message); $('loadNote').hidden = false; });
$('loadRetry').onclick = firstLoad; firstLoad();

/* ---------- Contact ---------- */
let submission = '';
$('cf').onsubmit = async e => {
  e.preventDefault(); const form = e.target, status = $('cfStatus'), button = $('cfSend'), data = Object.fromEntries(new FormData(form));
  const say = (text, kind, mail) => { status.className = 'form-status ' + kind; status.replaceChildren(text, ...(mail && contactEmail ? [' ', el('a', { href: `mailto:${contactEmail}?subject=${encodeURIComponent(data.subject || 'Portfolio message from ' + data.name)}&body=${encodeURIComponent(data.message)}` }, 'Open in your email app')] : [])); };
  form.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
  const bad = [...form.elements].find(i => i.willValidate && !i.checkValidity());
  if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); return say(bad.name === 'email' && bad.value ? 'Enter a valid email address.' : `Please fill in your ${bad.name}.`, 'error'); }
  button.disabled = true; button.classList.add('busy'); say('Sending…', '');
  try {
    
    // One id per message, kept until it is confirmed: sending again can never store it twice.
    data.submissionId = submission ||= newId();
    await api('/api/contact', 'POST', data, { open: true, again: true, onRetry: () => say('The connection is slow. Still sending…', '') }); submission = ''; 
    form.reset();
    // The server answers only after it has stored the message and read it back.
    say('', ''); form.hidden = true; $('cfDone').hidden = false; $('cfDone').focus({ preventScroll: true }); $('cfDone').scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }
  catch (x) { const f = x.field && form.elements[x.field]; if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); } say(x.message, 'error', !x.field); }
  finally { button.disabled = false; button.classList.remove('busy'); }
};

$('cfAgain').onclick = () => { $('cfDone').hidden = true; $('cf').hidden = false; $('cfName').focus(); };

/* ---------- Owner Studio (loaded on demand) ---------- */
async function studio(section) {
  $('lk').classList.add('open');
  try { await (await import('./js/studio.js')).openStudio({ refresh: refreshPublic, render: renderPublic, section, openInbox: () => studio('inbox') }); }
  catch (e) { console.error(e); $('lmsg').textContent = 'Owner Studio could not be loaded. Reload the page and try again.'; if (!$('dlg').open) $('dlg').showModal(); }
}
$('lk').onclick = () => studio(); $('dlg').addEventListener('close', () => $('lk').classList.remove('open'));
$('lfLock').append($('lk').querySelector('svg').cloneNode(true));
// The link in the notification email ends in #inbox.
const fromEmail = () => { if (location.hash === '#inbox') { end(); history.replaceState(null, '', location.pathname); studio('inbox'); } };
fromEmail(); addEventListener('hashchange', fromEmail);
if (wasSignedIn()) startWatch(() => studio('inbox'));

/* ---------- Page details ---------- */
$('toTop').onclick = () => scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
document.querySelectorAll('section.c').forEach((s, i) => s.append(el('span', { class: 'ref', 'aria-hidden': 'true' }, 'U' + (i + 1))));
initCursor(); initNeural(); initChip(); initLlm();
new IntersectionObserver(es => $('home').classList.toggle('live', es[es.length - 1].isIntersecting)).observe($('home'));
