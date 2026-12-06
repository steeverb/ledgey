// One account: statement checks, balances, source files and the full ledger.

import { esc, money, dateLabel, dateLabelLong, monthLabel, monthOf, uid, plural, cents } from '../util.js';
import {
  byId, accountLabel, ACCOUNT_KINDS, HOLDERS, statementChecks, balancesFor, accountHasRows, categoryOf,
} from '../model.js';
import { head, categoryOptions, amount } from './parts.js';

export const title = 'Account';

function sourceText(snap) {
  const s = snap.source || {};
  if (s.kind === 'pdf') return `${s.file}, page ${s.page}${s.label ? ` ("${s.label}")` : ''}`;
  if (s.kind === 'csv') return `${s.batchId} · row ${s.row} (running balance)`;
  return 'Typed in';
}

export function render(c) {
  const { data } = c;
  const acct = byId(data.accounts, c.arg);
  if (!acct) return head('Account not found') + '<p><a href="#/accounts">Back to Accounts</a></p>';
  const owed = acct.kind === 'credit';
  const shown = (v) => (v == null ? '—' : money(owed ? -v : v));
  const hasRows = accountHasRows(acct);
  const checks = statementChecks(data, acct.id);
  const batches = data.batches.filter((b) => b.accountId === acct.id).sort((a, b) => (b.periodEnd || '').localeCompare(a.periodEnd || ''));
  const rows = data.transactions.filter((t) => t.accountId === acct.id);
  const batchFilter = c.params.get('batch');
  const monthFilter = c.params.get('month') || (batchFilter ? null : c.month);
  const ledger = rows
    .filter((t) => (batchFilter ? t.batchId === batchFilter : monthOf(t.date) === monthFilter))
    .sort((a, b) => (a.row || 1e9) - (b.row || 1e9) || a.date.localeCompare(b.date));

  const meta = `${ACCOUNT_KINDS[acct.kind]?.label}${acct.mask ? ' · ending ' + acct.mask : ''} · code ${acct.code || ''} · ${HOLDERS[acct.owner] || 'Me'}`;

  const checksHtml = hasRows ? `<section class="card"><div class="card-head"><h2>Statement checks</h2><span class="muted small">Opening + rows = closing?</span></div>
    ${checks.length ? `<div class="table-wrap"><table><thead><tr><th>Statement</th><th class="num">Opening</th><th class="num">Money in</th><th class="num">Money out</th><th class="num">From rows</th><th class="num">Statement says</th><th>Status</th><th></th></tr></thead>
    <tbody>${checks.map((k) => `<tr>
      <td><b>${esc(monthLabel(k.month))}</b><div class="src">${esc(sourceText(k.snapshot))}</div>${k.from ? `<div class="small muted">${esc(dateLabel(k.from))} to ${esc(dateLabel(k.snapshot.periodEnd))}, ${plural(k.rowCount, 'row')}</div>` : ''}</td>
      <td class="num">${shown(k.opening)}</td>
      <td class="num">${k.moneyIn != null ? money(owed ? -k.moneyIn : k.moneyIn) : '—'}</td>
      <td class="num">${k.moneyOut != null ? money(owed ? -k.moneyOut : k.moneyOut) : '—'}</td>
      <td class="num">${shown(k.computed)}</td>
      <td class="num"><b>${shown(k.snapshot.closing)}</b></td>
      <td>${k.status === 'ties' ? '<span class="badge ties">Ties</span>' : k.status === 'off' ? `<span class="badge off">Off by ${money(Math.abs(k.diff))}</span>` : '<span class="badge no-opening">Needs an opening balance</span>'}</td>
      <td>${k.status === 'off' ? `<button class="btn small" data-reconcile="${esc(k.snapshot.id)}">Add reconciling row</button>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>
    <p class="note">A statement needs an opening balance, either typed in or from the statement before it, before its rows can be checked. A reconciling row is a manual row for the gap, so the month ties while the gap stays visible.</p>`
    : '<p class="muted small">No statement balances yet. Import the statement PDF on the Import page, or type the closing balance below.</p>'}
  </section>` : '';

  const snaps = balancesFor(data, acct.id).reverse();
  const snapsHtml = `<section class="card"><div class="card-head"><h2>${hasRows ? 'Statement balances' : 'Balance snapshots'}</h2><span class="muted small">${owed ? 'Amounts owed' : 'Month-end balances'}</span></div>
    ${!hasRows ? '<p class="note">This account has no transaction rows. Each month is one balance from the firm\'s statement, so contributions and market moves are not separated.</p>' : ''}
    ${snaps.length ? `<div class="table-wrap"><table><thead><tr><th>As of</th><th class="num">Closing</th><th class="num">Opening</th><th class="num">Change</th><th>Source</th><th></th></tr></thead>
    <tbody>${snaps.map((s, i) => {
      const prev = snaps[i + 1];
      const ch = prev ? cents(s.closing - prev.closing) : null;
      return `<tr><td>${esc(dateLabelLong(s.periodEnd))}</td><td class="num"><b>${shown(s.closing)}</b></td><td class="num">${shown(s.opening)}</td>
        <td class="num">${ch == null ? '—' : money(owed ? -ch : ch, { sign: true })}</td><td class="src">${esc(sourceText(s))}</td>
        <td><button class="link-btn small" data-del-balance="${esc(s.id)}">Delete</button></td></tr>`;
    }).join('')}</tbody></table></div>` : '<p class="muted small">None yet.</p>'}
    <details style="margin-top:10px"><summary><b>Type in a statement balance</b></summary>
      <form class="form" data-form="balance" style="margin-top:10px">
        <label>Statement end date<input type="date" name="periodEnd" required></label>
        <label>${owed ? 'New balance owed' : 'Closing balance'}<input type="number" step="0.01" name="closing" inputmode="decimal" required></label>
        ${hasRows ? `<label>${owed ? 'Previous balance owed' : 'Opening balance'} (optional)<input type="number" step="0.01" name="opening" inputmode="decimal"></label>
        <label>Statement start date (optional)<input type="date" name="periodStart"></label>` : ''}
        <button class="btn primary">Save balance</button>
      </form>
      <p class="note">Typed balances show "Typed in" as their source. Importing the PDF statement instead records the file and page.</p>
    </details>
  </section>`;

  const filesHtml = `<section class="card"><div class="card-head"><h2>Source files</h2><a class="small" href="#/import?acct=${esc(acct.id)}">Import a file</a></div>
    ${batches.length ? `<div class="table-wrap"><table><thead><tr><th>Batch</th><th>File</th><th>Period</th><th>Imported</th><th class="num">Rows</th><th></th></tr></thead>
    <tbody>${batches.map((b) => `<tr>
      <td class="mono">${esc(b.id)}</td><td>${esc(b.fileName || '')}</td>
      <td class="small">${b.periodStart ? `${esc(dateLabel(b.periodStart))} to ${esc(dateLabelLong(b.periodEnd))}` : esc(dateLabelLong(b.periodEnd || ''))}</td>
      <td class="small">${esc(dateLabelLong((b.importedAt || '').slice(0, 10)))}</td>
      <td class="num">${b.kind === 'pdf' ? 'balance' : `${b.rowCount}${b.rowsInFile && b.rowsInFile !== b.rowCount ? ` of ${b.rowsInFile}` : ''}`}</td>
      <td class="row" style="gap:12px">${b.kind === 'csv' ? `<a class="small" href="#/account/${esc(acct.id)}?batch=${esc(b.id)}">View</a>` : ''}<button class="link-btn small" data-del-batch="${esc(b.id)}">Remove</button></td>
    </tr>`).join('')}</tbody></table></div>
    <p class="note">"12 of 14" means two rows in that file were already in Ledgey from an earlier file.</p>` : '<p class="muted small">No files imported yet.</p>'}
  </section>`;

  const ledgerTitle = batchFilter ? `batch ${batchFilter}` : monthLabel(monthFilter);
  const ledgerHtml = hasRows ? `<section class="card"><div class="card-head"><h2>Rows in ${esc(ledgerTitle)} <span class="muted">${ledger.length}</span></h2>
      ${batchFilter ? `<a class="small" href="#/account/${esc(acct.id)}">Show ${esc(monthLabel(c.month))} instead</a>` : ''}</div>
    ${ledger.length ? `<div class="table-wrap"><table><thead><tr><th>Row</th><th>Date</th><th>Merchant</th><th>Category</th><th class="num">Amount</th></tr></thead>
    <tbody>${ledger.map((t) => `<tr><td class="mono">${t.row ? (batchFilter ? '' : esc(t.batchId) + ' · ') + t.row : '+'}</td><td>${esc(dateLabel(t.date))}</td><td>${esc(t.description)}</td>
      <td><select data-cat="${esc(t.id)}" aria-label="Category">${categoryOptions(data, categoryOf(data, t).id)}</select></td><td>${amount(t.amount)}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Row numbers are line numbers in the CSV, counting the header as line 1, so they match what you see when you open the file in Numbers. A + marks a row typed into Ledgey, which isn't in any file.</p>`
    : '<p class="muted small">No rows here.</p>'}
  </section>` : '';

  const editHtml = `<details class="card"><summary><b>Edit or remove this account</b></summary>
    <form class="form" data-form="edit" style="margin-top:10px">
      <label>Institution<input name="institution" value="${esc(acct.institution || '')}"></label>
      <label>Account name<input name="name" value="${esc(acct.name)}" required></label>
      <label>Type<select name="kind">${Object.entries(ACCOUNT_KINDS).map(([k, v]) => `<option value="${k}" ${k === acct.kind ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label>Last four digits<input name="mask" value="${esc(acct.mask || '')}" maxlength="4" inputmode="numeric"></label>
      <label>Short code<input name="code" value="${esc(acct.code || '')}" maxlength="6"></label>
      <label>Owner<select name="owner">${Object.entries(HOLDERS).map(([k, v]) => `<option value="${k}" ${k === acct.owner ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn">Save</button>
    </form>
    <div class="row" style="margin-top:14px"><button class="btn danger" data-delete-account>Remove account and all its rows</button></div>
  </details>`;

  return head(accountLabel(acct), esc(meta), '<a class="btn small" href="#/accounts">All accounts</a>')
    + `<div style="margin-top:14px">${checksHtml}${snapsHtml}${ledgerHtml}${filesHtml}${editHtml}</div>`;
}

export function bind(root, c) {
  const { data, store } = c;
  const acct = byId(data.accounts, c.arg);
  if (!acct) return;
  const owed = acct.kind === 'credit';
  const stored = (v) => (v === '' || v == null ? null : cents(owed ? -Number(v) : Number(v)));

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.dataset.reconcile) {
      const check = statementChecks(data, acct.id).find((k) => k.snapshot.id === t.dataset.reconcile);
      if (!check || check.status !== 'off') return;
      await store.put('transactions', {
        id: uid('t'), accountId: acct.id, batchId: null, row: null, date: check.snapshot.periodEnd,
        description: `Reconciling row for the ${monthLabel(check.month)} statement`, amount: check.diff,
        categoryId: 'uncategorized', holder: acct.owner || 'me', key: null, reconcile: true,
      });
      c.toast('Added a reconciling row. Recategorize it once you find the cause.');
      c.rerender();
    }
    if (t.dataset.delBalance) {
      if (!confirm('Delete this balance?')) return;
      await store.remove('balances', t.dataset.delBalance);
      c.rerender();
    }
    if (t.dataset.delBatch) {
      const id = t.dataset.delBatch;
      const its = data.transactions.filter((x) => x.batchId === id);
      if (!confirm(`Remove ${id}? This deletes ${plural(its.length, 'row')} that came from it, and any balance read from it.`)) return;
      await store.removeMany('transactions', its.map((x) => x.id));
      await store.removeMany('balances', data.balances.filter((b) => b.source?.batchId === id).map((b) => b.id));
      await store.remove('batches', id);
      c.go(`#/account/${acct.id}`);
      c.rerender();
    }
    if (t.hasAttribute('data-delete-account')) {
      const n = data.transactions.filter((x) => x.accountId === acct.id).length;
      if (!confirm(`Remove ${accountLabel(acct)} and its ${plural(n, 'row')}, files and balances? This can't be undone unless you have a backup.`)) return;
      await store.removeMany('transactions', data.transactions.filter((x) => x.accountId === acct.id).map((x) => x.id));
      await store.removeMany('balances', data.balances.filter((x) => x.accountId === acct.id).map((x) => x.id));
      await store.removeMany('batches', data.batches.filter((x) => x.accountId === acct.id).map((x) => x.id));
      await store.remove('profiles', acct.id);
      await store.remove('accounts', acct.id);
      c.go('#/accounts');
    }
  });

  root.addEventListener('change', async (e) => {
    const id = e.target.dataset.cat;
    if (!id) return;
    const t = byId(data.transactions, id);
    await store.put('transactions', { ...t, categoryId: e.target.value });
  });

  root.querySelector('[data-form="balance"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await store.put('balances', {
      id: uid('b'), accountId: acct.id,
      periodEnd: fd.get('periodEnd'),
      periodStart: fd.get('periodStart') || null,
      closing: stored(fd.get('closing')),
      opening: stored(fd.get('opening')),
      source: { kind: 'manual' },
    });
    c.toast('Balance saved.');
    c.rerender();
  });

  root.querySelector('[data-form="edit"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await store.put('accounts', {
      ...acct,
      institution: String(fd.get('institution')).trim(),
      name: String(fd.get('name')).trim(),
      kind: fd.get('kind'),
      mask: String(fd.get('mask') || '').replace(/\D/g, '').slice(-4),
      code: String(fd.get('code') || '').trim().toUpperCase() || acct.code,
      owner: fd.get('owner'),
    });
    c.toast('Saved.');
    c.rerender();
  });
}
