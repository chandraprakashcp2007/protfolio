// An educational walkthrough of how a language model processes text. All numbers are made up in the browser; no model is called.
import { $, el } from './util.js';

const STAGES = [
  ['Input', 'Everything starts as plain text. The model cannot read letters or words directly, so the text has to become numbers first.'],
  ['Tokenization', 'The text is cut into tokens: whole words or pieces of words. Each token has a fixed ID in the vocabulary of the model.'],
  ['Embeddings', 'Each ID is swapped for a long list of numbers that captures meaning. Tokens used in similar ways end up with similar lists.'],
  ['Attention', 'Every token looks back at the ones before it and decides which matter most. Select a token to see where it looks.'],
  ['Model processing', 'Attention and a small neural network repeat, layer after layer. Each pass refines what the model understands about the text.'],
  ['Output', 'The result is a probability for every possible next token. One is chosen, added to the text, and the whole process runs again.']
];
const NEXT = { with: ['data', 'Python', 'purpose', 'care'], data: ['and', 'to', 'pipelines', 'that'], python: ['and', 'to', 'code', 'models'], and: ['models', 'code', 'learn', 'data'], to: ['learn', 'build', 'solve', 'understand'], build: ['intelligent', 'secure', 'useful', 'better'], models: ['that', 'to', 'and', 'with'], that: ['learn', 'solve', 'help', 'scale'], learn: ['from', 'and', 'to', 'with'], code: ['that', 'to', 'and', 'with'], from: ['data', 'practice', 'mistakes', 'code'] };
const FALLBACK = ['and', 'to', 'with', 'that'];
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const unit = (s, i) => hash(s + '#' + i) % 1000 / 1000;
const softmax = v => { const e = v.map(Math.exp), t = e.reduce((a, b) => a + b, 0); return e.map(x => x / t); };
const MAX = 10;
function tokenize(text) {
  const out = []; for (const w of text.match(/[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) || []) { const c = [...w]; if (c.length > 8) out.push(c.slice(0, -4).join(''), '##' + c.slice(-4).join('')); else out.push(w); }
  return out.slice(-MAX);
}
export function initLlm() {
  const input = $('llmInput'), view = $('llmView'), steps = $('llmSteps'), play = $('llmPlay'); let stage = 0, tokens = [], focus = 0, timer = 0;
  const tabs = STAGES.map(([name], i) => { const b = el('button', { type: 'button', role: 'tab', id: 'llmTab' + i, 'aria-controls': 'llmView', onclick: () => { stop(); set(i); } }, el('span', { class: 'n' }, String(i + 1)), name); steps.append(b); return b; });
  steps.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); stop(); set((stage + d + 6) % 6); tabs[stage].focus(); } });
  const chip = (t, extra = {}) => el('span', { class: 'tok', ...extra }, t.replace('##', '·'));
  const draws = [
    () => el('p', { class: 'llm-text' }, input.value.trim() || 'Type something above.'),
    () => el('div', { class: 'tok-row' }, tokens.map(t => el('div', { class: 'tok-col' }, chip(t), el('small', {}, String(hash(t) % 50000))))),
    () => el('div', { class: 'emb' }, tokens.map(t => el('div', { class: 'emb-row' }, chip(t), el('div', { class: 'emb-cells' }, Array.from({ length: 24 }, (_, i) => el('i', { style: { '--v': unit(t, i).toFixed(2) } })))))),
    attention,
    () => el('div', { class: 'layers' }, Array.from({ length: 6 }, (_, i) => el('div', { class: 'layer', style: { '--i': 5 - i } }, el('span', {}, `Layer ${6 - i}`), el('b', {}, 'Attention'), el('b', {}, 'Neural network')))),
    output
  ];
  function attention() {
    focus = Math.min(focus, tokens.length - 1); const weights = softmax(tokens.slice(0, focus + 1).map((t, i) => unit(t + tokens[focus], i) * 3)), n = tokens.length, wrap = el('div', { class: 'att' });
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${n * 100} 150`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    weights.forEach((w, i) => { const a = i * 100 + 50, b = focus * 100 + 50, p = document.createElementNS(NS, 'path'), h = 150 - Math.min(140, 34 + Math.abs(a - b) * .28) * 1.3; p.setAttribute('d', i === focus ? `M${a - 14} 150C${a - 26} 100 ${a + 26} 100 ${a + 14} 150` : `M${a} 150C${a} ${h} ${b} ${h} ${b} 150`); p.style.strokeWidth = 1 + w * 9; p.style.opacity = .25 + w * .75; svg.append(p); });
    wrap.append(svg, el('div', { class: 'att-row' }, tokens.map((t, i) => el('button', { type: 'button', class: 'tok' + (i === focus ? ' on' : ''), 'aria-pressed': String(i === focus), onclick: () => { stop(); focus = i; set(3); view.querySelectorAll('.att-row button')[i].focus(); } }, t.replace('##', '·'), el('small', {}, i <= focus ? Math.round(weights[i] * 100) + '%' : '–')))));
    return wrap;
  }
  function output() {
    const lastWord = (tokens.at(-1) || '').toLowerCase(), words = NEXT[lastWord] || FALLBACK, p = softmax(words.map((w, i) => 1.8 - i * .6 + unit(w + lastWord, 1) * .4)); const order = words.map((w, i) => [w, p[i]]).sort((a, b) => b[1] - a[1]);
    return el('div', { class: 'out' }, order.map(([w, v]) => el('button', { type: 'button', class: 'out-row', 'aria-label': `Add “${w}”, ${Math.round(v * 100)} percent`, onclick: () => { stop(); input.value = (input.value.trim() + ' ' + w).slice(-120); refresh(); set(5); view.querySelector('.out-row')?.focus(); } }, el('span', {}, w), el('span', { class: 'bar' }, el('i', { style: { '--v': v.toFixed(3) } })), el('span', { class: 'pc' }, Math.round(v * 100) + '%'))), el('p', { class: 'note' }, 'Select a token to add it to the text and predict again.'));
  }
  function set(i) {
    stage = i; tabs.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; b.classList.toggle('done', k < i); });
    view.setAttribute('aria-labelledby', 'llmTab' + i); view.replaceChildren(el('p', { class: 'llm-explain' }, STAGES[i][1]), tokens.length || !i ? draws[i]() : el('p', { class: 'llm-text' }, 'Type something above.'));
  }
  const refresh = () => { tokens = tokenize(input.value); focus = tokens.length - 1; };
  const stop = () => { clearInterval(timer); timer = 0; play.textContent = 'Play all steps'; };
  play.onclick = () => { if (timer) return stop(); set(0); play.textContent = 'Stop'; timer = setInterval(() => { if (stage === 5) stop(); else set(stage + 1); }, 2600); };
  input.addEventListener('input', () => { stop(); refresh(); set(stage); }); $('llmForm').addEventListener('submit', e => { e.preventDefault(); set(1); });
  refresh(); set(1); initArchitecture();
}
const ARCH = [
  ['RAG', 'Retrieval-augmented generation', ['Question', 'Embed the question', 'Search a vector store', 'Add the best passages to the prompt', 'LLM writes the answer'], 'The model answers from documents you provide, so responses can use current or private information and point to their source.'],
  ['LLM', 'Large language model', ['Text', 'Tokens', 'Embeddings', 'Transformer layers', 'Next token'], 'A transformer trained on large amounts of text. It produces one token at a time, feeding each result back in as new input.'],
  ['NLP', 'Natural language processing', ['Raw text', 'Clean and split', 'Represent as numbers', 'Model', 'Label, summary or translation'], 'The wider field of working with language: classification, translation, search, summarising and conversation.'],
  ['ML', 'Machine learning', ['Data', 'Features', 'Train', 'Evaluate on unseen data', 'Deploy and monitor'], 'A model adjusts its parameters to reduce its error on examples. Testing on unseen data shows whether it really learned.']
];
function initArchitecture() {
  const tabs = $('archTabs'), panel = $('archPanel');
  const set = i => { [...tabs.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; }); const [, name, flow, text] = ARCH[i]; panel.setAttribute('aria-labelledby', 'archTab' + i); panel.replaceChildren(el('h3', {}, name), el('ol', { class: 'flow' }, flow.map(s => el('li', {}, s))), el('p', {}, text)); };
  ARCH.forEach(([id], i) => tabs.append(el('button', { type: 'button', role: 'tab', id: 'archTab' + i, 'aria-controls': 'archPanel', onclick: () => set(i) }, id)));
  tabs.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const i = ([...tabs.children].indexOf(document.activeElement) + d + 4) % 4; set(i); tabs.children[i].focus(); } }); set(0);
}
