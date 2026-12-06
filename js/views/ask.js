// Ask: plain-language questions, answered from your own rows.

import { esc } from '../util.js';
import { readQuestion, answer, askModel, EXAMPLES } from '../ask.js';
import { head } from './parts.js';

export const title = 'Ask';
const history = [];
let busy = false;

function answerHtml(item) {
  const a = item.answer;
  return `<section class="card answer">
    <p class="muted small">${esc(item.question)} · <span title="How the question was read">${item.via === 'ollama' ? 'read by Ollama on this Mac' : 'read by Ledgey'}</span></p>
    <h3>${esc(a.title)}</h3>
    ${a.figure ? `<div class="figure">${esc(a.figure)} <span class="muted small" style="font-weight:400">${esc(a.figureNote || '')}</span></div>` : ''}
    <p>${esc(a.lead)}</p>
    ${a.rows?.length ? `<ul class="list">${a.rows.map((r) => r.ask
      ? `<li><button class="chip" data-ask="${esc(r.ask)}">${esc(r.label)}</button></li>`
      : `<li><div class="grow">${r.href ? `<a href="${esc(r.href)}">${esc(r.label)}</a>` : esc(r.label)}</div><span class="num small">${esc(r.value)}</span></li>`).join('')}</ul>` : ''}
    ${a.link ? `<p style="margin-top:10px"><a href="${esc(a.link)}">${esc(a.linkText || 'See the rows')}</a></p>` : ''}
    ${item.note ? `<p class="note">${esc(item.note)}</p>` : ''}
  </section>`;
}

export function render(c) {
  const useModel = !!c.data.settings.ollamaOn;
  return head('Ask', useModel
    ? 'Questions are read by Ollama on this Mac. It sees your question and your category and account names, never amounts or rows. The figures come from your rows.'
    : 'Ledgey reads common questions itself. To handle freer phrasing, switch on Ollama in Settings.')
    + `<section class="card" style="margin-top:14px">
      <form class="ask-box" data-form="ask"><input name="q" placeholder="What's my cash flow looking like?" autocomplete="off" aria-label="Your question" ${busy ? 'disabled' : ''}>
        <button class="btn primary" ${busy ? 'disabled' : ''}>${busy ? 'Thinking' : 'Ask'}</button></form>
      <div class="chips">${EXAMPLES.map((e) => `<button class="chip" data-ask="${esc(e)}">${esc(e)}</button>`).join('')}</div>
    </section>
    ${history.map(answerHtml).join('')}`;
}

async function run(c, question) {
  if (!question.trim()) return;
  busy = true;
  c.rerender();
  const { data } = c;
  let intent;
  let via = 'built-in';
  let note = null;
  if (data.settings.ollamaOn) {
    try {
      intent = await askModel(question, data, c.month, { url: data.settings.ollamaUrl || 'http://localhost:11434', model: data.settings.ollamaModel || 'llama3.2' });
      via = 'ollama';
    } catch (e) {
      note = `Ollama didn't answer (${e.message}), so Ledgey read the question itself.`;
    }
  }
  if (!intent) intent = readQuestion(question, data, c.month);
  history.unshift({ question, answer: answer(intent, data), via, note });
  if (history.length > 20) history.pop();
  busy = false;
  c.rerender();
}

export function bind(root, c) {
  const form = root.querySelector('[data-form="ask"]');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(c, new FormData(form).get('q'));
  });
  root.addEventListener('click', (e) => {
    const q = e.target.closest('[data-ask]')?.dataset.ask;
    if (q) run(c, q);
  });
  if (!busy) form.querySelector('input').focus({ preventScroll: true });
}
