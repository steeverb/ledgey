// Categories: rename, recolor, budget, add, delete. Plus the rules that sort rows.

import { esc, money, uid } from '../util.js';
import { monthTotals, byId } from '../model.js';
import { head, categoryOptions } from './parts.js';

export const title = 'Categories';
const KIND_LABEL = { expense: 'Spending', income: 'Income', transfer: 'Transfer (left out of totals)' };

export function render(c) {
  const { data, month } = c;
  const spent = new Map(monthTotals(data, month).byCategory.map((x) => [x.category.id, x.amount]));
  const rows = data.categories.map((cat) => `<tr>
    <td><input type="color" value="${esc(cat.color)}" data-field="color" data-id="${esc(cat.id)}" aria-label="Color for ${esc(cat.name)}"></td>
    <td><input value="${esc(cat.name)}" data-field="name" data-id="${esc(cat.id)}" aria-label="Name" style="max-width:220px"></td>
    <td class="small muted">${esc(KIND_LABEL[cat.kind])}</td>
    <td>${cat.kind === 'expense' ? `<input type="number" min="0" step="10" inputmode="decimal" value="${cat.budget || ''}" placeholder="None" data-field="budget" data-id="${esc(cat.id)}" aria-label="Budget" style="width:110px">` : ''}</td>
    <td class="num"><a href="#/transactions?cat=${esc(cat.id)}&month=${month}">${money(spent.get(cat.id) || 0)}</a></td>
    <td>${['uncategorized', 'transfers', 'income'].includes(cat.id) ? '' : `<button class="link-btn small" data-delete="${esc(cat.id)}">Delete</button>`}</td>
  </tr>`).join('');

  const rules = data.rules.map((r) => `<li><div class="grow">Description contains <b>${esc(r.match)}</b></div>
    <span class="small">${esc(byId(data.categories, r.categoryId)?.name || 'Missing category')}</span>
    <button class="link-btn small" data-rule-delete="${esc(r.id)}">Remove</button></li>`).join('');

  return head('Categories and monthly budgets', 'Rename a category, change its color or budget, or delete it. Deleted categories move their rows to Uncategorized.')
    + `<section class="card" style="margin-top:12px"><div class="table-wrap"><table>
      <thead><tr><th>Color</th><th>Name</th><th>Counts as</th><th>Budget</th><th class="num">Spent this month</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div></section>
    <section class="card"><h2>New category</h2>
      <form class="form" data-form="new" style="margin-top:10px">
        <label>Name<input name="name" required></label>
        <label>Counts as<select name="kind"><option value="expense">Spending</option><option value="income">Income</option><option value="transfer">Transfer</option></select></label>
        <label>Color<input type="color" name="color" value="#087f4a"></label>
        <button class="btn primary">Add category</button>
      </form></section>
    <section class="card"><div class="card-head"><h2>Sorting rules</h2><span class="muted small">Applied to new imports, first match wins</span></div>
      ${rules ? `<ul class="list">${rules}</ul>` : '<p class="muted small">No rules yet.</p>'}
      <form class="form" data-form="rule" style="margin-top:12px">
        <label>Description contains<input name="match" required placeholder="e.g. trader joe"></label>
        <label>Category<select name="categoryId">${categoryOptions(data, 'groceries')}</select></label>
        <label class="check" style="flex-direction:row"><input type="checkbox" name="apply" checked> Also apply to existing uncategorized rows</label>
        <button class="btn">Add rule</button>
      </form></section>`;
}

export function bind(root, c) {
  const { data, store } = c;
  root.addEventListener('change', async (e) => {
    const { field, id } = e.target.dataset;
    if (!field) return;
    const cat = byId(data.categories, id);
    let v = e.target.value;
    if (field === 'budget') v = Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
    if (field === 'name' && !v.trim()) { c.rerender(); return; }
    await store.put('categories', { ...cat, [field]: field === 'name' ? v.trim() : v });
    c.rerender();
  });
  root.addEventListener('click', async (e) => {
    const del = e.target.dataset.delete;
    const ruleDel = e.target.dataset.ruleDelete;
    if (del) {
      const cat = byId(data.categories, del);
      const affected = data.transactions.filter((t) => t.categoryId === del);
      if (!confirm(`Delete ${cat.name}? ${affected.length} rows will move to Uncategorized.`)) return;
      await store.putMany('transactions', affected.map((t) => ({ ...t, categoryId: 'uncategorized' })));
      await store.removeMany('rules', data.rules.filter((r) => r.categoryId === del).map((r) => r.id));
      await store.remove('categories', del);
      c.rerender();
    }
    if (ruleDel) {
      await store.remove('rules', ruleDel);
      c.rerender();
    }
  });
  root.querySelector('[data-form="new"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await store.put('categories', { id: uid('c'), name: String(fd.get('name')).trim(), kind: fd.get('kind'), color: fd.get('color'), budget: 0 });
    c.rerender();
  });
  root.querySelector('[data-form="rule"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const match = String(fd.get('match')).trim().toLowerCase();
    if (!match) return;
    const categoryId = fd.get('categoryId');
    await store.put('rules', { id: uid('r'), match, categoryId });
    let moved = 0;
    if (fd.get('apply')) {
      const hits = data.transactions.filter((t) => t.categoryId === 'uncategorized' && t.description.toLowerCase().includes(match));
      moved = hits.length;
      await store.putMany('transactions', hits.map((t) => ({ ...t, categoryId })));
    }
    c.toast(moved ? `Rule added and ${moved} rows sorted.` : 'Rule added.');
    c.rerender();
  });
}
