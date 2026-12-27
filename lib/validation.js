'use strict';
// Schemas and validation for everything the owner can save. Pure functions, no I/O.
// Every failure is a ValidationError carrying the offending field, so the Studio can point at it.

class ValidationError extends Error {
  constructor(message, field, code = 'invalid') { super(message); this.name = 'ValidationError'; this.field = field; this.code = code; }
}

const text = (label, max, extra = {}) => ({ type: 'text', label, max, ...extra });
const area = (label, max, extra = {}) => ({ type: 'text', label, max, multiline: true, ...extra });
const url = (label, max = 500, extra = {}) => ({ type: 'url', label, max, ...extra });
const asset = (label, max = 1000) => ({ type: 'asset', label, max });
const { technologies, keyOf } = require('./skills');
const tags = (label, max = 1500) => ({ type: 'tags', label, max });
// Smaller copies of an uploaded photo: "/api/media/file/<id> 480w, …"
const srcset = label => ({ type: 'srcset', label, max: 1000 });
const flag = (label, initial = false) => ({ type: 'flag', label, initial });
const id = label => ({ type: 'id', label, max: 80 });

const COLLECTIONS = {
  projects: {
    title: text('Project title', 160, { required: true }), summary: text('Short description', 300), description: area('Description', 6000),
    languages: tags('Programming languages'), frameworks: tags('Frameworks'), libraries: tags('Libraries'), aiTools: tags('AI models and tools'), databases: tags('Databases'), cloud: tags('Cloud and deployment'), technologies: tags('Other technologies'),
    startDate: text('Start date', 40), endDate: text('Completion date', 40), thumbnailSet: srcset('Cover image'), thumbnailOriginal: asset('Cover image'),
    link: url('Project URL'), repo: url('Repository URL'), demo: url('Demo URL'), thumbnail: asset('Thumbnail'), images: { type: 'assets', label: 'Gallery images', max: 5000 },
    category: text('Category', 80), status: text('Status', 60), featured: flag('Featured')
  },
  certificates: {
    title: text('Certificate title', 200, { required: true }), issuer: text('Issuer', 200), issueDate: text('Issue date', 40), credentialId: text('Credential ID', 160),
    credentialUrl: url('Credential URL'), documentUrl: asset('Certificate file'), mediaId: id('Certificate file'), description: area('Notes', 2000)
  },
  internships: {
    role: text('Role', 200, { required: true }), company: text('Company', 200), startDate: text('Start date', 40), endDate: text('End date', 40),
    description: area('Description', 3000), link: url('Organization URL'),
    title: text('Internship title', 200), current: flag('Currently working here'), skills: area('Skills used', 1000), logo: asset('Organization logo'), logoOriginal: asset('Organization logo'),
    documentUrl: asset('Certificate file'), mediaId: id('Certificate file'), credentialUrl: url('Verification URL')
  },
  skills: { name: text('Skill name', 120, { required: true }), category: text('Category', 120), level: text('Level', 80), hidden: flag('Hide from the page') },
  education: {
    institution: text('Institution', 240, { required: true }), degree: text('Degree', 200), field: text('Field of study', 200),
    startDate: text('Start date', 40), endDate: text('End date', 40), description: area('Description', 3000)
  },
  achievements: {
    title: text('Title', 200, { required: true }), issuer: text('Issuer', 200), date: text('Date', 40), description: area('Description', 2000), link: url('Source URL')
  },
  socialLinks: { label: text('Link label', 80, { required: true }), url: url('URL', 500, { required: true }), platform: text('Platform', 40), active: flag('Active', true), icon: text('Icon', 40) }
};

const PROFILE = {
  fullName: text('Display name', 120), department: text('Department', 120), institution: text('Institution', 240), headline: text('Headline', 160),
  intro: area('Introduction', 5000), focusAreas: area('Focus areas', 2000),
  email: { type: 'email', label: 'Contact email', max: 254 }, phone: text('Phone', 50), location: text('Location', 160),
  github: url('GitHub URL'), linkedin: url('LinkedIn URL'), website: url('Website URL'),
  photoUrl: asset('Profile photograph'), photoMediaId: id('Profile photograph'), photoSet: srcset('Profile photograph'), photoOriginal: asset('Profile photograph'),
  resumeUrl: asset('Resume'), resumeMediaId: id('Resume'), resumeTitle: text('Resume title', 160), resumeUpdated: text('Resume date', 40), resumeSummary: area('Resume summary', 1000), resumeHidden: text('Resume visibility', 3),
  tagline: text('Hero label', 80), heroFocus: text('Hero focus', 160), contactHeading: text('Contact heading', 160), contactText: text('Contact text', 300), footerRole: text('Footer role line', 160), footerTagline: text('Footer tagline', 80)
};

// Used only while the owner has never saved these fields; saving an empty value hides them.
// Both are taken from the owner's own published introduction.
const PROFILE_DEFAULTS = {
  tagline: 'THINK. BUILD. INNOVATE.', heroFocus: 'AI, GenAI, Software Engineering', contactHeading: 'The next great thing starts with a conversation.', contactText: "Let's collaborate.",
  footerRole: 'Electronics & Computer Engineering | AI | Software Development', footerTagline: 'THINK. SPEAK. CREATE. SOLVE.',
  institution: 'Knowledge Institute of Technology (KIOT), Salem',
  focusAreas: [
    'Programming: Python, Data Structures & Algorithms',
    'AI & Machine Learning: Machine Learning, Deep Learning, NLP, Computer Vision',
    'Generative AI & LLM: Generative AI, LLMs, RAG, Intelligent Automation',
    'Software Development: Software Engineering, Full-Stack Development',
    'Electronics & Computer Engineering: Electronics, Computer Engineering',
    'Cybersecurity & Emerging Technologies: Cybersecurity, Ethical Hacking, Network Security, Cloud Computing'
  ].join('\n')
};

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MEDIA_PATH = /^\/api\/media\/file\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>"(),;:\\[\]]+@[^\s@<>"(),;:\\[\]]+\.[^\s@<>"(),;:\\[\]]+$/;
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

// Removes control characters and unpaired surrogates (both are rejected by Postgres jsonb). Quotes, emoji and other Unicode are kept.
function cleanText(value, multiline = false) {
  let v = value.toWellFormed().replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (!multiline) v = v.replace(/\s*\n\s*/g, ' ');
  return v.trim();
}

// Accepts what people actually paste ("github.com/me", "//site.com") and returns a safe absolute https URL.
function normalizeUrl(raw, label = 'Link', field) {
  const v = cleanText(raw);
  if (!v) return '';
  const fail = why => { throw new ValidationError(`${label}: ${why}`, field); };
  let candidate = v;
  if (v.startsWith('//')) candidate = 'https:' + v;
  else if (/^[^\s/:@]+\.[^\s/:@]+:\d+(?:[/?#]|$)/.test(v) || !/^[a-z][a-z0-9+.-]*:/i.test(v)) candidate = 'https://' + v;
  let u;
  try { u = new URL(candidate); } catch { fail('this is not a valid web address. Example: https://github.com/username'); }
  if (u.protocol === 'http:') fail('use a secure address that starts with https://');
  if (u.protocol !== 'https:') fail(`"${u.protocol}" links are not allowed. Use an https:// address.`);
  if (u.username || u.password) fail('remove the username or password from the address. For an email address, use the contact email field.');
  if (!/^[^.].*\.[^.]+$/.test(u.hostname)) fail('the address needs a full domain, for example https://example.com');
  return u.href;
}
const normalizeAsset = (raw, label, field) => MEDIA_PATH.test(raw.trim()) ? raw.trim() : normalizeUrl(raw, label, field);

function validateField(field, spec, raw) {
  if (spec.type === 'flag') {
    if (raw === '') return spec.initial;
    if (typeof raw !== 'boolean') throw new ValidationError(`${spec.label} must be on or off.`, field);
    return raw;
  }
  if (typeof raw !== 'string') throw new ValidationError(`${spec.label} must be text.`, field);
  let value;
  if (spec.type === 'url') value = normalizeUrl(raw, spec.label, field);
  else if (spec.type === 'asset') value = normalizeAsset(raw, spec.label, field);
  else if (spec.type === 'assets') value = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => normalizeAsset(s, spec.label, field)).join('\n');
  else if (spec.type === 'tags') {
    value = technologies(cleanText(raw, true)); const long = value.find(t => t.length > 60);
    if (long) throw new ValidationError(`${spec.label}: “${long.slice(0, 30)}…” is too long. Separate technologies with commas.`, field);
    value = value.join(', ');
  } else if (spec.type === 'srcset') {
    value = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (!value.every(s => /^\d{2,4}w$/.test(s.split(' ')[1]) && s.split(' ').length === 2 && MEDIA_PATH.test(s.split(' ')[0]))) throw new ValidationError(`${spec.label}: the image sizes are damaged. Upload the image again.`, field);
    value = value.join(', ');
  } else value = cleanText(raw, spec.multiline);
  if (value.length > spec.max) throw new ValidationError(`${spec.label} is too long (${value.length} of ${spec.max} characters).`, field);
  if (spec.type === 'email' && value && !EMAIL.test(value)) throw new ValidationError('Enter a valid contact email address.', field);
  if (spec.type === 'id' && value && !UUID.test(value)) throw new ValidationError(`${spec.label}: invalid file reference. Upload the file again.`, field, 'invalid_media');
  if (spec.required && !value) throw new ValidationError(`${spec.label} is required.`, field);
  return value;
}

// Full record: fields missing from the input keep their current value, or become empty on a new record.
function validateRecord(schema, input, current = {}) {
  if (!isPlainObject(input)) throw new ValidationError('The request must be a JSON object.', undefined, 'bad_request');
  const out = {};
  for (const [field, spec] of Object.entries(schema)) out[field] = validateField(field, spec, input[field] === undefined ? (current[field] ?? '') : input[field]);
  const iso = /^\d{4}-\d\d(-\d\d)?$/, { startDate: from, endDate: to } = out;
  if (!out.current && iso.test(from || '') && iso.test(to || '') && to.slice(0, from.length) < from.slice(0, to.length)) throw new ValidationError('The end date is before the start date.', 'endDate');
  return out;
}
// Patch: only the supplied fields are validated and returned.
function validatePatch(schema, input) {
  if (!isPlainObject(input)) throw new ValidationError('The request must be a JSON object.', undefined, 'bad_request');
  const out = {};
  for (const [field, spec] of Object.entries(schema)) if (input[field] !== undefined) out[field] = validateField(field, spec, input[field]);
  return out;
}

const CONTACT = {
  name: text('Name', 120, { required: true }), email: { type: 'email', label: 'Email', max: 254, required: true }, subject: text('Subject', 160), message: area('Message', 5000, { required: true })
};
function validateContact(input) {
  const out = validateRecord(CONTACT, input);
  if (out.message.length < 10) throw new ValidationError('Message is too short. Please write at least 10 characters.', 'message');
  return out;
}

const FILE_TYPES = {
  'application/pdf': { ext: 'pdf', max: 15 * 1024 * 1024, test: b => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  'image/jpeg': { ext: 'jpg', max: 8 * 1024 * 1024, test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', max: 8 * 1024 * 1024, test: b => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  'image/webp': { ext: 'webp', max: 8 * 1024 * 1024, test: b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  'image/gif': { ext: 'gif', max: 8 * 1024 * 1024, test: b => /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1')) }
};
const cleanFilename = (raw, ext) => cleanText(String(raw || '')).split(/[\\/]/).pop().slice(0, 120).toWellFormed() || `upload.${ext}`;

module.exports = { ValidationError, COLLECTIONS, PROFILE, PROFILE_DEFAULTS, UUID, FILE_TYPES, isPlainObject, cleanText, cleanFilename, normalizeUrl, validateRecord, validatePatch, validateContact, keyOf };
