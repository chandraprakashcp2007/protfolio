'use strict';
// Project technologies are the only record of what a project uses. The skills page is calculated from the projects and the
// owner's own skills on every read, so editing, unpublishing or deleting a project can never leave a stale or duplicate skill.
const { categories, aliases, fields } = require('./technologies.json');
const clean = s => String(s || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
const lower = s => clean(s).toLowerCase();
const known = new Map(Object.entries(categories).flatMap(([category, names]) => names.map(name => [lower(name), { name, category }])));
const lookup = s => known.get(lower(Object.hasOwn(aliases, lower(s)) ? aliases[lower(s)] : s));
const canonical = s => lookup(s)?.name || clean(s);
const keyOf = s => canonical(s).toLowerCase();
const split = v => String(v || '').split(/[,\n]/).map(clean).filter(Boolean);
// "python, React.js, PYTHON" -> ["Python", "React"]
const technologies = v => [...new Map(split(v).map(t => [keyOf(t), canonical(t)]).reverse()).values()].reverse();

// skills: the owner's own entries. projects: the projects to count. An own entry always decides name, category and level.
function mergeSkills(skills, projects) {
  const all = new Map();
  for (const s of skills) if (!all.has(keyOf(s.name))) all.set(keyOf(s.name), { ...s, manual: true, projects: [] });
  for (const p of projects) for (const field of Object.keys(fields)) for (const name of technologies(p[field])) {
    const k = keyOf(name); if (!all.has(k)) all.set(k, { name, category: lookup(name)?.category || fields[field].category, level: '', manual: false, projects: [] });
    const s = all.get(k); if (!s.projects.some(x => x.id === p.id)) s.projects.push({ id: p.id, title: p.title });
  }
  return [...all.values()].map(s => s.category || !lookup(s.name) ? s : { ...s, category: lookup(s.name).category }).filter(s => !s.hidden);
}
const catalog = { all: Object.values(categories).flat(), fields: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { label: f.label, suggest: f.suggest.flatMap(c => categories[c]) }])) };
module.exports = { mergeSkills, technologies, keyOf, catalog };
