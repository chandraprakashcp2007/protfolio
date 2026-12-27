import { $, el, api, readJson, ApiError, getCsrf, setCsrf, formatDate } from './util.js';
import { SKILL_CATEGORIES } from './chip.js';
import { showPreview, openViewer } from './viewer.js';

const PDF = 'application/pdf', IMAGES = 'image/jpeg,image/png,image/webp,image/gif', DATE_HINT = 'For example 2026-03 or March 2026';
// Field: [key, label, type, hint]. Upload: { url, id, label, accept, multiple }.
const SECTIONS = {
  profile: { label: 'Profile', kind: 'profile', fields: [['fullName', 'Display name'], ['headline', 'Headline'], ['department', 'Department'], ['institution', 'College or organization'], ['intro', 'Introduction', 'textarea', 'Leave an empty line between paragraphs. The first two are always visible.'], ['focusAreas', 'Focus areas', 'textarea', 'One group per line, for example “Programming: Python, JavaScript”.'], ['email', 'Contact email', 'email'], ['phone', 'Phone'], ['location', 'Location'], ['github', 'GitHub', 'url'], ['linkedin', 'LinkedIn', 'url'], ['website', 'Website', 'url']], uploads: [{ url: 'photoUrl', id: 'photoMediaId', label: 'Profile photograph', accept: IMAGES }] },
  socialLinks: { label: 'Links', one: 'link', fields: [['label', 'Name', 'text', 'For example LeetCode or Kaggle'], ['url', 'Web address', 'url']] },
  projects: { label: 'Projects', one: 'project', fields: [['title', 'Title'], ['description', 'Description', 'textarea'], ['technologies', 'Technologies', 'text', 'Separate with commas'], ['link', 'Project link', 'url'], ['demo', 'Demo link', 'url'], ['repo', 'Source code link', 'url']], uploads: [{ url: 'thumbnail', label: 'Cover image', accept: IMAGES }, { url: 'images', label: 'More images', accept: IMAGES, multiple: true }] },
  certificates: { label: 'Certificates', one: 'certificate', uploads: [{ url: 'documentUrl', id: 'mediaId', label: 'Certificate file (PDF or image)', accept: PDF + ',' + IMAGES }], fields: [['title', 'Certificate title'], ['issuer', 'Issuer'], ['issueDate', 'Issue date', 'date'], ['credentialUrl', 'Credential link', 'url'], ['description', 'Notes', 'textarea']] },
  internships: { label: 'Internships', one: 'internship', fields: [['role', 'Role'], ['company', 'Company'], ['startDate', 'Start', 'text', DATE_HINT], ['endDate', 'End', 'text', DATE_HINT], ['description', 'Description', 'textarea'], ['link', 'Organization link', 'url']] },
  skills: { label: 'Skills', one: 'skill', fields: [['name', 'Skill'], ['category', 'Category', 'text', 'Pick a suggested category or type your own.', SKILL_CATEGORIES], ['level', 'Level', 'text', 'Beginner, Familiar, Intermediate, Advanced or Expert also shows a meter.']] },
  education: { label: 'Education', one: 'education entry', fields: [['institution', 'Institution'], ['degree', 'Degree'], ['field', 'Field of study'], ['startDate', 'Start', 'text', DATE_HINT], ['endDate', 'End', 'text', DATE_HINT], ['description', 'Description', 'textarea']] },
  achievements: { label: 'Achievements', one: 'achievement', fields: [['title', 'Title'], ['issuer', 'Issuer'], ['date', 'Date', 'text', DATE_HINT], ['description', 'Description', 'textarea'], ['link', 'Source link', 'url']] },
  resume: { label: 'Resume', kind: 'profile', uploads: [{ url: 'resumeUrl', id: 'resumeMediaId', label: 'Resume (PDF)', accept: PDF }], fields: [['resumeTitle', 'Title'], ['resumeUpdated', 'Last updated', 'date'], ['resumeSummary', 'Short summary', 'textarea']] },
  media: { label: 'Files', kind: 'media' }
};
const dlg = $('dlg'), lf = $('lf'), studio = $('studio'), form = $('studioEditor'), list = $('studioList');
let data = null, section = 'profile', editing = null, dirty = false, uploading = 0, refreshPublic = async () => {};
const def = () => SECTIONS[section], itemTitle = x => x.title || x.name || x.role || x.institution || x.label || 'Untitled';
const button = (text, onclick, cls = 'btn sm') => el('button', { type: 'button', class: cls, onclick }, text);
const flash = (text, error = false) => { const m = $('studioMsg'); m.textContent = text; m.classList.toggle('error', error); if (text) m.scrollIntoView({ block: 'nearest' }); };
const canLeave = () => !(dirty || uploading) || confirm('Discard the changes you have not saved?');

function showLogin(message = '') { lf.hidden = false; studio.hidden = true; $('lo').hidden = true; $('lmsg').textContent = message; $('pw').focus(); }
// An expired session keeps the open form: its values are restored after signing in again.
function fail(e) {
  if (e.status === 401) { if (!form.hidden) { editing = { ...editing, ...values() }; } setCsrf(null); return showLogin(`${e.message}${dirty ? ' Your unsaved text is kept.' : ''}`); }
  flash(e.message, true);
  if (e.field) { const f = def().uploads?.find(u => u.id === e.field || u.url === e.field), input = f ? $('up_' + f.url) : form.elements[e.field]; if (input) { const id = 'err_' + e.field; input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id); input.closest('.field').append(el('p', { class: 'field-error', id }, e.message)); input.focus(); } }
}
async function load() { data = await api('/api/studio'); lf.hidden = true; studio.hidden = false; $('lo').hidden = false; render(); }
export async function openStudio(refresh) {
  refreshPublic = refresh; if (!dlg.open) dlg.showModal(); if (!studio.hidden && data) return;
  try { const me = await api('/api/me'); if (me.authenticated) { setCsrf(me.csrf); await load(); } else showLogin(me.expired ? 'Your session expired. Please sign in again.' : ''); } catch (e) { showLogin(e.message); }
}
lf.onsubmit = async e => {
  e.preventDefault(); const b = lf.querySelector('[type=submit]'), keep = dirty; b.disabled = true; $('lmsg').textContent = '';
  try { setCsrf((await api('/api/login', 'POST', { password: $('pw').value })).csrf); $('pw').value = ''; await load(); if (keep) dirty = true; } catch (x) { $('lmsg').textContent = x.message; } finally { b.disabled = false; }
};
$('lo').onclick = async () => { if (!canLeave()) return; try { await api('/api/logout', 'POST', {}); } catch (e) { return flash('Sign out failed: ' + e.message, true); } setCsrf(null); data = editing = null; dirty = false; showLogin(); dlg.close(); };
const close = () => { if (canLeave()) { if (dirty) { dirty = false; editing = null; if (data) render(); } dlg.close(); } };
dlg.querySelector('[data-close]').onclick = close; dlg.addEventListener('cancel', e => { if (e.target === dlg) { e.preventDefault(); close(); } });
addEventListener('beforeunload', e => { if (dirty || uploading) { e.preventDefault(); e.returnValue = ''; } });

function render() {
  $('studioNav').replaceChildren(...Object.entries(SECTIONS).map(([key, s]) => { const n = s.kind === 'media' ? data.media.length : s.kind ? 0 : data.collections[key].length; return el('button', { type: 'button', class: key === section ? 'active' : '', 'aria-current': key === section ? 'page' : undefined, onclick: () => { if (key === section || !canLeave()) return; section = key; editing = null; dirty = false; $('studioSearch').value = ''; flash(''); render(); } }, s.label, n > 0 && el('small', {}, String(n))); }));
  $('studioToolbar').hidden = !!def().kind; if (def().one) $('studioAdd').textContent = `Add ${def().one}`;
  if (def().kind === 'profile' && !editing) editing = { ...data.profile };
  list.hidden = def().kind === 'profile'; renderList(); if (editing) renderEditor(); else { form.hidden = true; form.replaceChildren(); }
}
$('studioSearch').oninput = renderList; $('studioFilter').onchange = renderList; $('studioSort').onchange = renderList;
$('studioAdd').onclick = () => { if (canLeave()) edit({}); };
function edit(item) { editing = { ...item }; dirty = false; flash(''); renderEditor(); form.scrollIntoView({ block: 'nearest' }); form.querySelector('input:not([type=hidden]),textarea')?.focus(); }

function renderList() {
  if (def().kind === 'profile') return list.replaceChildren();
  if (def().kind === 'media') return list.replaceChildren(...(data.media.length ? data.media.map(a => el('article', { class: 'studio-entry' }, a.mimeType.startsWith('image/') && el('img', { src: a.url, alt: '', loading: 'lazy' }), el('strong', {}, a.filename), el('small', {}, `${a.mimeType === PDF ? 'PDF' : 'Image'}, ${(a.size / 1048576).toFixed(2)} MB`), el('div', { class: 'entry-actions' }, button('Open', () => openViewer([{ ...a, title: a.filename }])), button('Delete', () => removeMedia(a))))) : [el('p', { class: 'empty' }, 'No files yet. Files you upload in other sections are listed here.')]));
  const all = data.collections[section], q = $('studioSearch').value.toLowerCase(), filter = $('studioFilter').value, manual = $('studioSort').value === 'order';
  let items = all.filter(x => (filter === 'all' || (filter === 'published') === x.published) && Object.values(x).join(' ').toLowerCase().includes(q)); if (!manual) items = [...items].sort((a, b) => itemTitle(a).localeCompare(itemTitle(b)));
  if (!items.length) return list.replaceChildren(el('p', { class: 'empty' }, all.length ? 'Nothing matches this search or filter.' : `Nothing here yet. Use “Add ${def().one}” to create the first one.`));
  const movable = manual && items.length === all.length && all.length > 1;
  list.replaceChildren(...items.map((item, i) => {
    const row = el('article', { class: 'studio-entry' }, el('strong', {}, itemTitle(item)), el('span', { class: 'pill' + (item.published ? ' published' : '') }, item.published ? 'Published' : 'Draft'), el('small', {}, [item.url || item.issuer || item.company || item.category || item.degree || item.description, formatDate(item.issueDate || item.date)].filter(Boolean).join(' · ')),
      el('div', { class: 'entry-actions' }, button('Edit', () => { if (canLeave()) edit(item); }), button('Delete', () => removeItem(item)), movable && el('button', { type: 'button', class: 'btn sm', disabled: i === 0, 'aria-label': `Move ${itemTitle(item)} up`, onclick: () => move(item.id, i - 1) }, '↑'), movable && el('button', { type: 'button', class: 'btn sm', disabled: i === items.length - 1, 'aria-label': `Move ${itemTitle(item)} down`, onclick: () => move(item.id, i + 1) }, '↓')));
    if (movable) { row.draggable = true; row.ondragstart = e => e.dataTransfer.setData('text/plain', item.id); row.ondragover = e => e.preventDefault(); row.ondrop = e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id !== item.id) move(id, i); }; }
    return row;
  }));
}
async function move(id, to) {
  const key = section, ids = data.collections[key].map(x => x.id), from = ids.indexOf(id); if (from < 0) return; ids.splice(to, 0, ids.splice(from, 1)[0]);
  try { data.collections[key] = (await api(`/api/reorder/${key}`, 'PUT', { ids })).items; if (section === key) renderList(); flash('Order saved.'); syncPublic(); } catch (e) { fail(e); }
}
const syncPublic = () => refreshPublic().catch(() => flash('Saved, but the page behind Owner Studio could not be refreshed. Reload to see the change.', true));

function values() { const out = {}; for (const [k] of def().fields) out[k] = form.elements[k].value; for (const u of def().uploads || []) for (const k of [u.url, u.id].filter(Boolean)) out[k] = form.elements[k].value; return out; }
function renderEditor() {
  const s = def(), item = editing, isProfile = s.kind === 'profile'; form.hidden = false;
  const fields = s.fields.map(([key, label, type = 'text', hint, options]) => {
    const id = 'edit_' + key, value = item[key] || '', props = { id, name: key };
    let control;
    if (type === 'textarea') control = el('textarea', { ...props, rows: key === 'intro' ? 10 : 4 });
    else control = el('input', { ...props, type: type === 'date' ? (!value || /^\d{4}-\d\d-\d\d$/.test(value) ? 'date' : 'text') : type === 'email' ? 'email' : 'text', inputmode: type === 'url' ? 'url' : undefined, placeholder: type === 'url' ? 'https://' : undefined, autocomplete: 'off', spellcheck: type === 'url' ? 'false' : undefined });
    control.value = value; if (hint) control.setAttribute('aria-describedby', id + '_h'); if (options) control.setAttribute('list', id + '_l');
    return el('div', { class: 'field' }, el('label', { for: id }, label), control, hint && el('small', { id: id + '_h' }, hint), options && el('datalist', { id: id + '_l' }, options.map(o => el('option', { value: o }))));
  });
  const uploads = (s.uploads || []).map(u => uploadField(u, item)), buttons = isProfile || !item.published
    ? [button('Publish', () => save(true), 'btn p'), button('Save draft', () => save(false), 'btn')] : [button('Save and publish', () => save(true), 'btn p'), button('Move to drafts', () => save(false), 'btn')];
  if (!isProfile) buttons.push(button('Cancel', () => { if (canLeave()) { editing = null; dirty = false; render(); } }, 'btn'));
  const title = isProfile ? s.label : item.id ? `Edit ${s.one}` : `New ${s.one}`;
  form.replaceChildren(el('h3', {}, title), ...(isProfile && data.profileHasDraft ? [el('p', { class: 'note' }, 'Your profile or resume has changes that visitors cannot see until you publish them.')] : []), ...(section === 'certificates' || section === 'resume' ? [...uploads, ...fields] : [...fields, ...uploads]), el('div', { class: 'editor-actions' }, buttons));
}
form.onsubmit = e => e.preventDefault(); form.oninput = e => { dirty = true; e.target.removeAttribute?.('aria-invalid'); e.target.closest?.('.field')?.querySelector('.field-error')?.remove(); };

function uploadField(u, item) {
  const url = el('input', { type: 'hidden', name: u.url }), id = u.id && el('input', { type: 'hidden', name: u.id }), status = el('small', { role: 'status' }), preview = el('div', { class: 'upload-preview' });
  url.value = item[u.url] || ''; if (id) id.value = item[u.id] || '';
  const input = el('input', { type: 'file', id: 'up_' + u.url, accept: u.accept, multiple: !!u.multiple });
  const drop = url0 => { url.value = u.multiple ? url.value.split('\n').filter(x => x !== url0).join('\n') : ''; if (id) id.value = ''; dirty = true; status.textContent = 'Removed. Save to apply. The file itself stays under Files.'; show(); };
  function show(file) {
    const urls = url.value.split('\n').filter(Boolean); if (!urls.length && !file) return preview.replaceChildren();
    if (u.multiple) return preview.replaceChildren(...urls.map(x => el('div', { class: 'thumb' }, el('img', { src: x, alt: '' }), button('Remove', () => drop(x)))));
    const asset = data.media.find(a => a.url === url.value), box = el('div', { class: 'upload-page' }), doc = file ? { url: URL.createObjectURL(file), mimeType: mimeOf(file), file } : { url: url.value, mimeType: asset?.mimeType };
    preview.replaceChildren(box, el('div', { class: 'entry-actions' }, url.value && button('Open full size', () => openViewer([{ url: url.value, mimeType: asset?.mimeType, title: asset?.filename || u.label }])), url.value && button('Remove file', () => drop())));
    showPreview(box, doc, { alt: 'File preview', width: 480 });
  }
  input.onchange = async () => {
    const files = [...input.files]; uploading++; setBusy(); let done = 0;
    for (const file of files) try {
      if (!u.multiple) show(file); status.textContent = `Uploading ${file.name}…`;
      const asset = await upload(file, u.accept, p => { status.textContent = `Uploading ${file.name}: ${p}%`; }); data.media.unshift(asset); done++;
      url.value = u.multiple ? [url.value, asset.url].filter(Boolean).join('\n') : asset.url; if (id) id.value = asset.id; dirty = true; show();
      if (section === 'certificates' && form.elements.title && !form.elements.title.value) form.elements.title.placeholder = asset.filename.replace(/\.\w+$/, '');
      status.textContent = `${done > 1 ? done + ' files' : file.name} uploaded. Save to apply.`;
    } catch (e) { show(); status.textContent = ''; fail(e.status === 401 ? e : new ApiError(`${file.name}: ${e.message}`, { field: u.url })); break; }
    uploading--; input.value = ''; setBusy();
  };
  show(); return el('div', { class: 'field upload-field' }, el('label', { for: 'up_' + u.url }, u.label), input, status, preview, url, id);
}
const setBusy = () => form.querySelectorAll('.editor-actions .btn').forEach(b => { b.disabled = uploading > 0; });
const mimeOf = f => f.type || { pdf: PDF, jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[f.name.split('.').pop().toLowerCase()] || '';
function transfer(method, url, file, headers, progress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open(method, url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = e => { if (e.lengthComputable) progress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => ok(x); x.onerror = () => no(new ApiError('the upload was interrupted. Check your connection and try again.')); x.send(file);
  });
}
async function upload(file, accept, progress) {
  const type = mimeOf(file); if (!accept.split(',').includes(type)) throw new ApiError(accept === PDF ? 'choose a PDF file.' : accept === IMAGES ? 'choose a JPEG, PNG, WebP or GIF image.' : 'choose a PDF, JPEG, PNG, WebP or GIF file.');
  const max = type === PDF ? 15 : 8; if (file.size > max * 1048576) throw new ApiError(`the file is larger than the ${max} MB limit.`);
  // Hosting limits request bodies to 4.5 MB, so larger files go straight to storage.
  if (file.size > 4 * 1048576) {
    const s = await api('/api/upload/sign', 'POST', { mimeType: type, size: file.size });
    if (s.direct) { const x = await transfer('PUT', s.uploadUrl, file, { 'Content-Type': type }, progress); if (x.status < 200 || x.status > 299) throw new ApiError('storage refused the file. Please try again.'); return api('/api/upload/complete', 'POST', { id: s.id, mimeType: type, filename: file.name }); }
  }
  const x = await transfer('POST', '/api/upload', file, { 'Content-Type': type, 'X-File-Name': encodeURIComponent(file.name.toWellFormed?.() ?? file.name), 'X-CSRF-Token': getCsrf() || '' }, progress);
  return readJson(x.status, x.getResponseHeader('content-type'), x.responseText);
}
async function save(publish) {
  form.querySelectorAll('.field-error').forEach(e => e.remove()); form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  const key = section, item = editing, v = values(); form.querySelectorAll('.editor-actions .btn').forEach(b => { b.disabled = true; }); flash('Saving…');
  try {
    if (def().kind === 'profile') { await api('/api/profile', 'POST', { profile: v, publish }); dirty = false; editing = null; data = await api('/api/studio'); render(); flash(publish ? 'Published. Visitors can see it now.' : 'Draft saved. Visitors still see the published version.'); }
    else {
      const saved = await api(`/api/items/${key}${item.id ? '/' + item.id : ''}`, item.id ? 'PUT' : 'POST', { ...v, published: publish }), items = data.collections[key], i = items.findIndex(x => x.id === saved.id);
      if (i < 0) items.push(saved); else items[i] = saved; dirty = false; editing = null; render(); flash(publish ? 'Published. Visitors can see it now.' : 'Saved as a draft. Visitors cannot see it.');
    }
    if (publish || item.published) syncPublic();
  } catch (e) { fail(e); } finally { setBusy(); }
}
async function removeItem(item) {
  if (!confirm(`Delete “${itemTitle(item)}”? This cannot be undone.`)) return; const key = section;
  try { await api(`/api/items/${key}/${item.id}`, 'DELETE'); data.collections[key] = data.collections[key].filter(x => x.id !== item.id); if (editing?.id === item.id) { editing = null; dirty = false; } render(); flash('Deleted.'); syncPublic(); } catch (e) { fail(e); }
}
async function removeMedia(a) {
  if (!confirm(`Delete the file “${a.filename}”? This cannot be undone.`)) return;
  try { await api(`/api/media/${a.id}`, 'DELETE'); data.media = data.media.filter(x => x.id !== a.id); render(); flash('File deleted.'); } catch (e) { fail(e); }
}
