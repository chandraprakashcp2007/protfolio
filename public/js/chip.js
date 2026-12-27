// Electronics-inspired pieces: the interactive processor floorplan and the skill board made of small IC packages.
import { $, el } from './util.js';

const BLOCKS = {
  control: ['Control unit', 'Reads each instruction and tells the other blocks what to do and when.'],
  registers: ['Registers', 'A handful of tiny, extremely fast storage slots for the values being used right now.'],
  alu: ['ALU', 'The arithmetic logic unit adds, subtracts and compares numbers. This is where the calculation happens.'],
  npu: ['AI accelerator', 'Runs thousands of multiply-and-add steps side by side, which is most of the work in a neural network.'],
  cache: ['Cache', 'Keeps recently used data close to the core, because main memory is far slower.'],
  io: ['Memory and I/O', 'Connects the chip through its pins to RAM, sensors, storage and the network.']
};
const STEPS = [
  ['Fetch', ['io', 'cache', 'control'], 'The next instruction travels from memory, through the cache, to the control unit.'],
  ['Decode', ['control', 'registers'], 'The control unit works out what the instruction means and selects the registers it needs.'],
  ['Execute', ['registers', 'alu'], 'The values leave the registers and the ALU performs the calculation.'],
  ['Write back', ['alu', 'registers', 'cache'], 'The result is stored in a register, ready for the next instruction.']
];
export function initChip() {
  const floor = $('chipFloor'), info = $('chipInfo'), run = $('chipRun'); let timer = 0;
  const blocks = Object.fromEntries(Object.entries(BLOCKS).map(([id, [name]]) => [id, el('button', { type: 'button', class: 'blk b-' + id, 'aria-pressed': 'false', onclick: () => { stop(); show([id], name, BLOCKS[id][1]); } }, name)]));
  floor.append(el('div', { class: 'die-grid' }, Object.values(blocks)));
  const show = (ids, title, text, step) => {
    for (const [id, b] of Object.entries(blocks)) b.setAttribute('aria-pressed', String(ids.includes(id)));
    info.replaceChildren(el('h3', {}, title), el('p', {}, text), step !== undefined && el('ol', { class: 'cycle', 'aria-hidden': 'true' }, STEPS.map(([n], i) => el('li', { class: i === step ? 'on' : i < step ? 'done' : '' }, n))) || '');
  };
  const stop = () => { clearTimeout(timer); timer = 0; run.textContent = 'Run an instruction'; };
  const step = i => { const [title, ids, text] = STEPS[i]; show(ids, title, text, i); if (i < 3) timer = setTimeout(step, 2600, i + 1); else stop(); };
  run.onclick = () => { if (timer) return stop(); run.textContent = 'Stop'; step(0); };
  show(['alu'], ...BLOCKS.alu);
}

export const SKILL_CATEGORIES = ['Programming', 'AI & Machine Learning', 'Generative AI & LLM', 'Software Development', 'Electronics & Computer Engineering', 'Databases', 'Cloud & Deployment', 'Cybersecurity & Emerging Technologies'];
const rank = name => { const i = SKILL_CATEGORIES.findIndex(c => c.toLowerCase() === name.toLowerCase()); return i < 0 ? 99 : i; };
// Groups by the owner's own category text; the six standard categories come first, every other category follows in the owner's order.
export function skillGroupsFrom(skills) {
  const groups = new Map();
  for (const s of skills) { const k = (s.category || '').trim() || 'Skills'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  return [...groups].sort((a, b) => rank(a[0]) - rank(b[0]));
}
// The meter appears only when the owner's own wording maps to a level.
function skillLevel(level) {
  const pc = /^(\d{1,3})\s*%$/.exec(level || ''); if (pc) return Math.min(5, Math.max(1, Math.round(pc[1] / 20)));
  return { beginner: 1, basic: 1, learning: 1, familiar: 2, elementary: 2, intermediate: 3, proficient: 4, advanced: 4, expert: 5 }[(level || '').trim().toLowerCase()] || 0;
}
export const skillBoard = groups => groups.map(([name, items]) => el('div', { class: 'skill-group' }, el('h3', {}, name), el('ul', {}, items.map(s => {
  const n = skillLevel(s.level);
  return el('li', { class: 'ic' }, el('span', { class: 'skill-name' }, s.name), s.level && el('span', { class: 'meta' }, s.level), s.projects?.length > 0 && el('span', { class: 'uses' }, el('b', {}, s.projects.length === 1 ? '1 project' : `${s.projects.length} projects`), s.projects.map(p => el('a', { href: '#project-' + p.id }, p.title))), n > 0 && el('span', { class: 'meter', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => el('i', { class: i < n ? 'on' : '' }))));
}))));
