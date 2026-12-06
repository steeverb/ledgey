// Overview: the month at a glance, with every figure one click from its rows.

import { esc, money, monthName, plural } from '../util.js';
import {
  monthTotals, budgetStatus, netWorth, alerts, txInMonth, monthProgress, HOLDERS, totals,
} from '../model.js';
import { donut, progress } from '../charts.js';
import { head, trace, noData, rowList } from './parts.js';

export const title = 'Overview';
let selected = null;

export function render(c) {
  const { data, month } = c;
  if (!data.accounts.length && !data.transactions.length) return head('Overview') + noData(c);
  const t = monthTotals(data, month);
  const b = budgetStatus(data, month);
  const nw = netWorth(data, month);
  const al = alerts(data, month);
  const today = monthProgress(month, c.today);
  const mName = monthName(month);

  const accountsCard = `<section class="card span-4"><div class="card-head"><h2>Accounts</h2><a class="small" href="#/accounts">See all accounts</a></div>
    <div class="kv"><span class="k">Cash</span><span class="num">${money(nw.cash)}</span></div>
    <div class="kv"><span class="k">Credit card debt</span><span class="num">${money(nw.debt)}</span></div>
    <div class="kv"><span class="k">Investments and retirement</span><span class="num">${money(nw.invest)}</span></div>
    <div class="kv total"><span>Net worth</span><a class="num" href="#/networth">${money(nw.total)}</a></div>
  </section>`;

  const budgetCard = `<section class="card span-4"><div class="card-head"><h2>Budget</h2><span class="muted">${mName}</span></div>
    ${b.rows.length ? `<div class="big">${money(b.spentInBudgets, { whole: true })}</div>
      <div class="muted small">spent of ${money(b.budgetTotal, { whole: true })} budgeted</div>
      ${progress(b.pct, { state: b.pct > 1 ? 'over' : b.pct >= 0.85 ? 'warn' : 'ok', today, label: 'Budget used' })}
      <div class="small">${b.budgetTotal - b.spentInBudgets >= 0 ? `${money(b.budgetTotal - b.spentInBudgets, { whole: true })} left` : `${money(b.spentInBudgets - b.budgetTotal, { whole: true })} over`}</div>`
    : `<p class="muted small">No budgets yet. <a href="#/budgets">Set monthly amounts</a>.</p>`}
  </section>`;

  const flowCard = `<section class="card span-4"><div class="card-head"><h2>Cash flow</h2><span class="muted">${mName}</span></div>
    <div class="kv"><span class="k">Earned</span><a class="num pos" href="#/transactions?cat=income&month=${month}">${money(t.income)}</a></div>
    <div class="kv"><span class="k">Spent</span><a class="num" href="#/transactions?kind=expense&month=${month}">${money(t.spend)}</a></div>
    <div class="kv total"><span>Net ${mName}</span><span class="num ${t.net >= 0 ? 'pos' : 'neg'}">${money(t.net, { sign: true })}</span></div>
    <p class="note" style="margin-top:8px">Transfers between your own accounts and card payments are left out.</p>
  </section>`;

  const alertCard = `<section class="card span-12"><div class="card-head"><h2>Alerts</h2><span class="badge ${al.length ? 'warn' : 'ok'}">${al.length || 'None'}</span></div>
    ${al.length ? `<ul class="list">${al.map((a) => `<li class="alert-item"><span class="badge ${a.kind === 'unreconciled' ? 'bad' : 'warn'}">${esc(a.tag)}</span>
      <div class="grow">${esc(a.text)}</div><a class="btn small" href="${esc(a.href)}">Review</a></li>`).join('')}</ul>`
    : '<p class="muted small">Every account with a statement ties out, and nothing is over budget.</p>'}
  </section>`;

  const segs = t.byCategory.map((x) => ({ id: x.category.id, value: x.amount, color: x.category.color, label: x.category.name }));
  const sel = segs.find((s) => s.id === selected);
  const center = sel ? money(sel.value, { whole: true }) : money(t.spend, { whole: true });
  const legend = segs.map((s) => `<li><button data-action="pick" data-id="${esc(s.id)}" class="${s.id === selected ? 'on' : ''}">
    <span class="dot" style="background:${esc(s.color)}"></span>${esc(s.label)}<span class="amt">${money(s.value)}</span></button></li>`).join('');
  const behind = sel ? txInMonth(data, month).filter((x) => x.categoryId === sel.id).sort((a, b) => a.amount - b.amount) : [];
  const spendCard = `<section class="card span-7"><div class="card-head"><h2>Spending</h2><span class="muted">${mName}</span></div>
    ${segs.length ? `<div class="donut-wrap">${donut(segs, { selected, center, centerSub: sel ? sel.label : 'spent' })}<ul class="legend">${legend}</ul></div>` : '<p class="muted small">No spending this month.</p>'}
    ${sel ? `<div style="margin-top:14px"><div class="card-head"><h3>Rows behind ${esc(sel.label)} <span class="muted">${behind.length}</span></h3>
      <div class="row"><a class="small" href="#/transactions?cat=${esc(sel.id)}&month=${month}">Open in Transactions</a><button class="link-btn small" data-action="pick" data-id="">Clear</button></div></div>
      ${rowList(data, behind)}</div>` : ''}
  </section>`;

  const recent = [...txInMonth(data, month)].sort((a, b) => b.date.localeCompare(a.date) || a.row - b.row).slice(0, 8);
  const recentCard = `<section class="card span-5"><div class="card-head"><h2>Recent transactions</h2><a class="small" href="#/transactions?month=${month}">All transactions</a></div>
    ${rowList(data, recent, { empty: `No rows for ${mName} yet.` })}</section>`;

  const near = b.rows.filter((r) => r.state !== 'ok').slice(0, 5);
  const nearCard = `<section class="card span-6"><div class="card-head"><h2>Fast approaching budgets</h2><a class="small" href="#/budgets">Budgets</a></div>
    ${near.length ? near.map((r) => `<div class="budget-row"><div class="row"><b>${esc(r.category.name)}</b><span class="small ${r.state === 'over' ? 'neg' : ''}">${r.left >= 0 ? `${money(r.left, { whole: true })} left` : `${money(-r.left, { whole: true })} over`}</span></div>
      ${progress(r.pct, { state: r.state, today, label: r.category.name })}<div class="small muted">${money(r.spent, { whole: true })} of ${money(r.budget, { whole: true })}</div></div>`).join('')
    : '<p class="muted small">No category is above 85% of its budget.</p>'}
  </section>`;

  const byHolder = Object.entries(HOLDERS)
    .map(([k, v]) => ({ id: k, name: v, amt: totals(data, txInMonth(data, month, { holder: k })).spend }))
    .filter((h) => h.id === 'me' || h.amt > 0);
  const holderCard = `<section class="card span-6"><div class="card-head"><h2>Spending by cardholder</h2><span class="muted">${mName}</span></div>
    ${byHolder.map((h) => `<div class="kv"><span class="k">${esc(h.name)}</span><span class="num">${money(h.amt)}</span></div>`).join('')}
    <p class="note" style="margin-top:8px">Based on the Me, Partner or Shared tag on each row. Nothing is shared between your two copies of Ledgey.</p>
  </section>`;

  return head('Overview', `${plural(data.accounts.length, 'account')} on this device`)
    + trace(c, '<a href="#/accounts">Check source accounts</a>')
    + `<div class="grid">${accountsCard}${budgetCard}${flowCard}${al.length ? alertCard : ''}${spendCard}${recentCard}${nearCard}${holderCard}${al.length ? '' : alertCard}</div>`;
}

export function bind(root, c) {
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action="pick"],[data-action="donut-pick"]');
    if (!el) return;
    const id = el.dataset.id || null;
    selected = id && id !== selected ? id : null;
    c.rerender();
  });
}
