// Pieces several screens share.

import { esc, money, dateLabel } from '../util.js';
import { traceLine, accountLabel, byId, sourceLabel, HOLDERS, categoryOf } from '../model.js';

export function head(title, sub = '', actions = '') {
  return `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;
}

export function trace(c, extra = '') {
  return `<div class="trace"><span>${esc(traceLine(c.data, c.month))}</span>${extra}</div>`;
}

export function amount(v, { colored = true } = {}) {
  const cls = colored ? (v > 0 ? 'pos' : '') : '';
  return `<span class="num ${cls}">${esc(money(v))}</span>`;
}

export function noData(c) {
  return `<div class="card empty">
    <h2>Nothing here yet</h2>
    <p class="muted">Add an account, then import a CSV or statement you downloaded from your bank. You can also load made-up sample data to look around first.</p>
    <div class="row"><a class="btn primary" href="#/import">Import a file</a><a class="btn" href="#/settings">Load sample data</a></div>
  </div>`;
}

export function categoryOptions(data, selected, { includeAll = false } = {}) {
  const opts = data.categories.map((cat) => `<option value="${esc(cat.id)}" ${cat.id === selected ? 'selected' : ''}>${esc(cat.name)}</option>`).join('');
  return (includeAll ? `<option value="">All categories</option>` : '') + opts;
}

export function accountOptions(data, selected, { includeAll = false, rowsOnly = false } = {}) {
  const list = data.accounts.filter((a) => !rowsOnly || ['checking', 'savings', 'credit'].includes(a.kind));
  return (includeAll ? '<option value="">All accounts</option>' : '')
    + list.map((a) => `<option value="${esc(a.id)}" ${a.id === selected ? 'selected' : ''}>${esc(accountLabel(a))}</option>`).join('');
}

export function holderOptions(selected, { includeAll = false } = {}) {
  return (includeAll ? '<option value="">Both</option>' : '')
    + Object.entries(HOLDERS).map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`).join('');
}

export function sourceCell(data, tx) {
  const label = sourceLabel(data, tx);
  if (!tx.batchId) return `<span class="src">${esc(label)}</span>`;
  return `<span class="src"><a href="#/account/${esc(tx.accountId)}?batch=${esc(tx.batchId)}" title="Open this file's rows">${esc(label)}</a></span>`;
}

// A compact list of rows, used on Overview and in drill-downs.
export function rowList(data, txs, { empty = 'No rows.' } = {}) {
  if (!txs.length) return `<p class="muted small">${esc(empty)}</p>`;
  return `<ul class="list">${txs.map((t) => {
    const acct = byId(data.accounts, t.accountId);
    return `<li><span class="dot" style="background:${esc(categoryOf(data, t).color)}"></span>
      <div class="grow"><div class="title">${esc(t.description)}</div>
      <div class="sub">${esc(dateLabel(t.date))} · ${esc(accountLabel(acct))} · ${sourceCell(data, t)}</div></div>
      ${amount(t.amount)}</li>`;
  }).join('')}</ul>`;
}

export function statusBadge(status) {
  return `<span class="badge ${esc(status.code)}">${esc(status.text)}</span>`;
}

// Downloads a text file the user can save.
export function download(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
