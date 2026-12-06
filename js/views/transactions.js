// Transactions: every row, filterable, with its category, cardholder and source.

import { esc, money, dateLabel, monthLabel, monthRange, todayISO, uid, plural, sum } from '../util.js';
import { byId, accountLabel, categoryOf, merchantKey, normalizeMerchant } from '../model.js';
import { head, categoryOptions, accountOptions, holderOptions, sourceCell, amount } from './parts.js';

export const title = 'Transactions';
const LIMIT = 600;

function filters(c) {
  const p = c.params;
  const all = p.get('all') === '1';
  let from = p.get('from');
  let to = p.get('to');
  if (!from && !all) [from] = monthRange(c.month);
  if (!to && !all) [, to] = monthRange(c.month);
  if (from && from.length === 7) [from] = monthRange(from);
  if (to && to.length === 7) [, to] = monthRange(to);
  return {
    from, to, all,
    cat: p.get('cat') || '',
    acct: p.get('acct') || '',
    holder: p.get('holder') || '',
    q: p.get('q') || '',
    kind: p.get('kind') || '',
  };
}

function apply(c, f) {
  const q = normalizeMerchant(f.q);
  return c.data.transactions.filter((t) =>
    (!f.from || t.date >= f.from) && (!f.to || t.date <= f.to)
    && (!f.cat || t.categoryId === f.cat || (f.cat === 'uncategorized' && !byId(c.data.categories, t.categoryId)))
    && (!f.acct || t.accountId === f.acct)
    && (!f.holder || t.holder === f.holder)
    && (!f.kind || categoryOf(c.data, t).kind === f.kind)
    && (!q || normalizeMerchant(t.description).includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.row || 0) - (b.row || 0));
}

function hashFor(f, change = {}) {
  const n = { ...f, ...change };
  const parts = [];
  if (n.all) parts.push('all=1');
  else if (n.from && n.to) parts.push(`from=${n.from}`, `to=${n.to}`);
  for (const k of ['cat', 'acct', 'holder', 'q', 'kind']) if (n[k]) parts.push(`${k}=${encodeURIComponent(n[k])}`);
  return `#/transactions${parts.length ? '?' + parts.join('&') : ''}`;
}

export function render(c) {
  const { data } = c;
  const f = filters(c);
  const rows = apply(c, f);
  const shown = rows.slice(0, LIMIT);
  const span = f.all ? 'All months' : f.from.slice(0, 7) === f.to.slice(0, 7) ? monthLabel(f.from.slice(0, 7)) : `${dateLabel(f.from)}, ${f.from.slice(0, 4)} to ${dateLabel(f.to)}, ${f.to.slice(0, 4)}`;
  const net = sum(rows, (t) => t.amount);

  const filterBar = `<section class="card"><form class="form" data-form="filters" onsubmit="return false">
    <label>Search<input type="search" name="q" value="${esc(f.q)}" placeholder="Merchant or description"></label>
    <label>Account<select name="acct">${accountOptions(data, f.acct, { includeAll: true })}</select></label>
    <label>Category<select name="cat">${categoryOptions(data, f.cat, { includeAll: true })}</select></label>
    <label>Cardholder<select name="holder">${holderOptions(f.holder, { includeAll: true })}</select></label>
    <label>Show<select name="span"><option value="month" ${!f.all ? 'selected' : ''}>${esc(f.all ? monthLabel(c.month) : span)}</option><option value="all" ${f.all ? 'selected' : ''}>All months</option></select></label>
  </form></section>`;

  const table = shown.length ? `<div class="table-wrap"><table>
    <thead><tr><th>Date</th><th>Merchant</th><th>Category</th><th>Cardholder</th><th>Account</th><th class="num">Amount</th><th>Source</th><th></th></tr></thead>
    <tbody>${shown.map((t) => `<tr>
      <td class="num" style="text-align:left">${esc(dateLabel(t.date))}</td>
      <td>${esc(t.description)}</td>
      <td><select data-cat="${esc(t.id)}" aria-label="Category">${categoryOptions(data, byId(data.categories, t.categoryId) ? t.categoryId : 'uncategorized')}</select></td>
      <td><select data-holder="${esc(t.id)}" aria-label="Cardholder">${holderOptions(t.holder)}</select></td>
      <td class="small">${esc(accountLabel(byId(data.accounts, t.accountId)))}</td>
      <td>${amount(t.amount)}</td>
      <td>${sourceCell(data, t)}</td>
      <td>${!t.batchId ? `<button class="link-btn small" data-delete="${esc(t.id)}" aria-label="Delete this row">Delete</button>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>
    ${rows.length > LIMIT ? `<p class="note">Showing the newest ${LIMIT} of ${rows.length}. Narrow the filters to see the rest.</p>` : ''}`
    : '<p class="muted">No rows match these filters.</p>';

  const add = `<details class="card" ${c.params.get('add') ? 'open' : ''}><summary><b>Add a transaction by hand</b></summary>
    <p class="note" style="margin-top:8px">Rows you add here show "Manual entry" as their source, so they never pass for a bank row.</p>
    ${data.accounts.length ? `<form class="form" data-form="add" style="margin-top:10px">
      <label>Date<input type="date" name="date" required value="${todayISO()}"></label>
      <label>Merchant<input name="description" required placeholder="e.g. Corner Deli"></label>
      <label>Amount<input name="amount" type="number" step="0.01" min="0" inputmode="decimal" required></label>
      <label>Type<select name="type"><option value="expense">Expense</option><option value="income">Income</option></select></label>
      <label>Category<select name="categoryId">${categoryOptions(data, 'uncategorized')}</select></label>
      <label>Cardholder<select name="holder">${holderOptions(data.settings.defaultHolder || 'me')}</select></label>
      <label>Account<select name="accountId">${accountOptions(data, f.acct)}</select></label>
      <button class="btn primary" type="submit">Add</button>
    </form>` : '<p class="muted">Add an account first, on the Accounts page.</p>'}
  </details>`;

  return head('Transactions', `${esc(span)} · ${plural(rows.length, 'row')} · net ${esc(money(net, { sign: true }))}`)
    + filterBar
    + `<section class="card" style="margin-top:16px">${table}</section>`
    + add;
}

export function bind(root, c) {
  const f = filters(c);
  const form = root.querySelector('[data-form="filters"]');
  form.addEventListener('change', (e) => {
    const fd = new FormData(form);
    const all = fd.get('span') === 'all';
    c.go(hashFor({ ...f, all, from: all ? null : f.from, to: all ? null : f.to }, {
      q: fd.get('q'), acct: fd.get('acct'), cat: fd.get('cat'), holder: fd.get('holder'), kind: e.target.name === 'cat' ? '' : f.kind,
    }));
  });
  form.querySelector('[name="q"]').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); }
  });

  root.addEventListener('change', async (e) => {
    const { data, store } = c;
    if (e.target.dataset.holder) {
      const t = byId(data.transactions, e.target.dataset.holder);
      await store.put('transactions', { ...t, holder: e.target.value });
      return;
    }
    if (!e.target.dataset.cat) return;
    const t = byId(data.transactions, e.target.dataset.cat);
    const oldCat = t.categoryId;
    const newCat = e.target.value;
    await store.put('transactions', { ...t, categoryId: newCat });
    const key = merchantKey(t.description);
    const similar = data.transactions.filter((x) => x.id !== t.id && x.categoryId === oldCat && merchantKey(x.description) === key);
    const catName = byId(data.categories, newCat)?.name;
    c.rerender();
    if (key.length >= 3) {
      c.toast(`Moved to ${catName}.`, {
        label: similar.length ? `Also move ${similar.length} similar and remember` : 'Remember for future imports',
        run: async () => {
          await store.put('rules', { id: uid('r'), match: key, categoryId: newCat });
          await store.putMany('transactions', similar.map((x) => ({ ...x, categoryId: newCat })));
          c.toast(`Rows containing "${key}" will go to ${catName}.`);
          c.rerender();
        },
      });
    }
  });

  root.addEventListener('click', async (e) => {
    const id = e.target.dataset.delete;
    if (!id) return;
    if (!confirm('Delete this manual row?')) return;
    await c.store.remove('transactions', id);
    c.rerender();
  });

  root.querySelector('[data-form="add"]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const amt = Math.abs(Number(fd.get('amount')) || 0);
    if (!amt) return;
    await c.store.put('transactions', {
      id: uid('t'),
      accountId: fd.get('accountId'),
      batchId: null,
      row: null,
      date: fd.get('date'),
      description: String(fd.get('description')).trim(),
      amount: fd.get('type') === 'income' ? amt : -amt,
      categoryId: fd.get('categoryId'),
      holder: fd.get('holder'),
      key: null,
    });
    c.toast('Added.');
    c.rerender();
  });
}
