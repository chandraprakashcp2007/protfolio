// Searchable multi-select for technologies. The value is a comma-separated text in a hidden field; anything typed can be added.
import { el } from './util.js';
export function techPicker({ id, name, value, suggest, all }) {
  const hidden = el('input', { type: 'hidden', name }), chips = el('ul', { class: 'pick-chips' }), box = el('ul', { class: 'pick-list', id: id + '_o', role: 'listbox', hidden: true });
  const input = el('input', { id, type: 'text', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id + '_o', 'aria-autocomplete': 'list', placeholder: 'Search or type your own' });
  let picked = String(value || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean), at = -1, shown = [];
  const has = t => picked.some(p => p.toLowerCase() === t.toLowerCase());
  const sync = () => {
    hidden.value = picked.join(', ');
    chips.replaceChildren(...picked.map(t => el('li', {}, t, el('button', { type: 'button', 'aria-label': `Remove ${t}`, onclick: () => { picked = picked.filter(p => p !== t); sync(); changed(); input.focus(); } }, '✕')))); chips.hidden = !picked.length;
  };
  const changed = () => hidden.dispatchEvent(new Event('input', { bubbles: true }));
  const add = text => { let n = 0; for (const raw of text.split(',')) { const t = raw.trim(), known = all.find(x => x.toLowerCase() === t.toLowerCase()) || t; if (t && !has(known)) { picked.push(known); n++; } } input.value = ''; if (n) { sync(); changed(); } };
  const mark = () => { [...box.children].forEach((o, i) => o.setAttribute('aria-selected', String(i === at))); if (at >= 0) { input.setAttribute('aria-activedescendant', box.children[at].id); box.children[at].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant'); };
  const show = open => {
    const q = input.value.trim().toLowerCase(); shown = (q ? all : suggest).filter(t => !has(t) && t.toLowerCase().includes(q)).sort((a, b) => b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q)).slice(0, 40);
    if (q && !has(q) && !all.some(t => t.toLowerCase() === q)) shown.push(input.value.trim());
    at = q && shown.length ? 0 : -1; box.hidden = !open || !shown.length; input.setAttribute('aria-expanded', String(!box.hidden));
    box.replaceChildren(...shown.map((t, i) => el('li', { id: `${id}_o${i}`, role: 'option', onpointerdown: e => { e.preventDefault(); add(t); show(true); } }, all.includes(t) ? t : `Add “${t}”`))); mark();
  };
  input.oninput = () => { if (input.value.includes(',')) add(input.value); show(true); }; input.onfocus = input.onclick = () => show(true);
  input.onblur = () => { add(input.value); show(false); };   // typed text is never lost
  input.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) return show(true); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); const t = at >= 0 && !box.hidden ? shown[at] : input.value; if (t) { add(t); show(true); } }
    else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopPropagation(); show(false); }
    else if (e.key === 'Backspace' && !input.value && picked.length) { picked.pop(); sync(); changed(); show(true); }
  };
  sync(); return el('div', { class: 'pick' }, chips, el('div', { class: 'pick-box' }, input, box), hidden);
}
