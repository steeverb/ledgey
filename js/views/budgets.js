// Budgets: a monthly amount per category, with progress bars and a TODAY marker.

import { esc, money, monthName, cents } from '../util.js';
import { budgetStatus, monthTotals, monthProgress } from '../model.js';
import { progress } from '../charts.js';
import { head, trace } from './parts.js';

export const title = 'Budgets';

export function render(c) {
  const { data, month } = c;
  const b = budgetStatus(data, month);
  const t = monthTotals(data, month);
  const spentBy = new Map(t.byCategory.map((x) => [x.category.id, x.amount]));
  const today = monthProgress(month, c.today);
  const cats = data.categories.filter((x) => x.kind === 'expense');

  const total = `<section class="card"><div class="card-head"><h2>${esc(monthName(month))} total</h2>
      <span class="muted small">${money(t.spend, { whole: true })} spent in all categories</span></div>
    ${b.rows.length ? `<div class="big">${money(b.spentInBudgets, { whole: true })} <span class="muted small" style="font-weight:400">spent of ${money(b.budgetTotal, { whole: true })}</span></div>
      ${progress(b.pct, { state: b.pct > 1 ? 'over' : b.pct >= 0.85 ? 'warn' : 'ok', today, label: 'Total budget' })}`
    : '<p class="muted">Type a monthly amount next to any category below to start a budget.</p>'}
  </section>`;

  const rows = cats.map((cat) => {
    const spent = cents(spentBy.get(cat.id) || 0);
    const pct = cat.budget ? spent / cat.budget : 0;
    const state = pct > 1 ? 'over' : pct >= 0.85 ? 'warn' : 'ok';
    return `<div class="budget-row">
      <div class="row">
        <span class="row" style="gap:8px"><span class="dot" style="background:${esc(cat.color)}"></span>
        <a href="#/transactions?cat=${esc(cat.id)}&month=${month}"><b>${esc(cat.name)}</b></a></span>
        <span class="row small">
          <span class="${state === 'over' ? 'neg' : 'muted'}">${cat.budget ? (cat.budget - spent >= 0 ? `${money(cat.budget - spent, { whole: true })} left` : `${money(spent - cat.budget, { whole: true })} over`) : `${money(spent, { whole: true })} spent`}</span>
          <label class="row" style="gap:4px">$<input type="number" min="0" step="10" inputmode="decimal" style="width:100px" data-budget="${esc(cat.id)}" value="${cat.budget || ''}" placeholder="No budget" aria-label="Monthly budget for ${esc(cat.name)}"></label>
        </span>
      </div>
      ${cat.budget ? progress(pct, { state, today, label: cat.name }) + `<div class="small muted">${money(spent, { whole: true })} of ${money(cat.budget, { whole: true })}</div>` : ''}
    </div>`;
  }).join('');

  return head('Budgets', 'Monthly amounts per category. Bars turn amber at 85% and red when over.')
    + trace(c)
    + total
    + `<section class="card"><div class="card-head"><h2>Categories</h2><a class="small" href="#/categories">Edit categories</a></div>${rows}</section>`;
}

export function bind(root, c) {
  root.addEventListener('change', async (e) => {
    const id = e.target.dataset.budget;
    if (!id) return;
    const cat = c.data.categories.find((x) => x.id === id);
    const v = Math.max(0, Number(e.target.value) || 0);
    await c.store.put('categories', { ...cat, budget: Math.round(v * 100) / 100 });
    c.rerender();
  });
}
