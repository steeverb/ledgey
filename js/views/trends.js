// Trends: six months of spending and net income, and spending by category per month.

import { esc, money, monthName } from '../util.js';
import { trend } from '../model.js';
import { bars } from '../charts.js';
import { head, trace } from './parts.js';

export const title = 'Trends';

export function render(c) {
  const { data, month } = c;
  const months = trend(data, month, 6);
  const label = (m) => monthName(m).slice(0, 3);
  const first = months[0].month;

  const spend = bars(months.map((m) => ({ label: label(m.month), value: m.spend, href: `#/transactions?kind=expense&month=${m.month}` })));
  const net = bars(months.map((m) => ({ label: label(m.month), value: m.net, href: `#/transactions?month=${m.month}` })));

  const catIds = new Map();
  for (const m of months) for (const x of m.byCategory) catIds.set(x.category.id, x.category);
  const cats = [...catIds.values()].sort((a, b) => a.name.localeCompare(b.name));
  const table = cats.length ? `<div class="table-wrap"><table>
    <thead><tr><th>Category</th>${months.map((m) => `<th class="num">${label(m.month)}</th>`).join('')}</tr></thead>
    <tbody>${cats.map((cat) => `<tr><td><span class="row" style="gap:8px"><span class="dot" style="background:${esc(cat.color)}"></span>${esc(cat.name)}</span></td>
      ${months.map((m) => {
        const v = m.byCategory.find((x) => x.category.id === cat.id)?.amount || 0;
        return `<td class="num">${v ? `<a href="#/transactions?cat=${esc(cat.id)}&month=${m.month}">${money(v, { whole: true })}</a>` : '<span class="muted">·</span>'}</td>`;
      }).join('')}</tr>`).join('')}
    <tr><td><b>Total</b></td>${months.map((m) => `<td class="num"><b>${money(m.spend, { whole: true })}</b></td>`).join('')}</tr>
    </tbody></table></div>` : '<p class="muted">No spending in these months yet.</p>';

  return head('Trends', `${monthName(first)} to ${monthName(month)} ${month.slice(0, 4)}`)
    + trace(c)
    + `<div class="grid">
      <section class="card span-6"><div class="card-head"><h2>Spending</h2><span class="muted">by month</span></div>${spend}</section>
      <section class="card span-6"><div class="card-head"><h2>Net income</h2><span class="muted">earned minus spent</span></div>${net}</section>
      <section class="card span-12"><div class="card-head"><h2>Spending by category</h2><span class="muted">Click a figure to see its rows</span></div>${table}</section>
    </div>`;
}
