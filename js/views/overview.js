// Overview: the month at a glance, with every figure one click from its rows.

import { esc, money, monthName, plural, dateLabel, dateLabelLong } from '../util.js';
import { buildICS, googleCalendarUrl } from '../ics.js';
import {
  monthTotals, budgetStatus, netWorth, alerts, txInMonth, monthProgress, HOLDERS, totals,
  cardPayments, accountLabel,
} from '../model.js';
import { donut, progress } from '../charts.js';
import { head, trace, noData, rowList, download } from './parts.js';

export const title = 'Overview';
let selected = null;

function reminder(p) {
  const name = accountLabel(p.account);
  const notes = [`Statement ${dateLabelLong(p.snapshot.periodEnd)}: ${money(p.owed)} owed.`];
  if (p.minimum != null) notes.push(`Minimum payment ${money(p.minimum)}.`);
  notes.push('From Ledgey.');
  return { uid: `ledgey-${p.snapshot.id}@ledgey`, date: p.dueDate, title: `Pay ${name}`, notes: notes.join(' '), alarmDays: [3, 0] };
}

export function render(c) {
  const { data, month } = c;
  if (!data.accounts.length && !data.transactions.length) return head('Overview') + noData(c);
  const t = monthTotals(data, month);
  const b = budgetStatus(data, month);
  const nw = netWorth(data, month);
  const al = alerts(data, month, c.today);
  const pays = cardPayments(data, c.today).filter((p) => p.days >= -30 || p.state === 'overdue');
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

  const STATE = {
    paid: ['ok', 'Paid in full'], minimum: ['ok', 'Minimum paid'], overdue: ['bad', 'Overdue'], due: ['warn', 'Due'],
  };
  const when = (p) => (p.days === 0 ? 'today' : p.days === 1 ? 'tomorrow' : p.days > 1 ? `in ${plural(p.days, 'day')}` : `${plural(-p.days, 'day')} ago`);
  const payCard = pays.length ? `<section class="card span-12"><div class="card-head"><h2>Card payments</h2>
      <button class="btn small" data-action="ics-all">Add all to Apple Calendar</button></div>
    ${pays.map((p) => `<div class="acct-card">
      <div class="grow"><a href="#/account/${esc(p.account.id)}"><b>${esc(accountLabel(p.account))}</b></a>
        <div class="small">Due ${esc(dateLabelLong(p.dueDate))}, ${when(p)} <span class="badge ${STATE[p.state][0]}">${STATE[p.state][1]}</span></div>
        <div class="src">Statement ${esc(dateLabelLong(p.snapshot.periodEnd))}: ${money(p.owed)} owed${p.minimum != null ? `, minimum ${money(p.minimum)}` : ''}${p.paid > 0 ? ` · ${money(p.paid)} paid since` : ''}</div></div>
      <div class="bal row" style="gap:6px;justify-content:flex-end">
        <a class="btn small" href="${esc(googleCalendarUrl(reminder(p)))}" target="_blank" rel="noopener">Google Calendar</a>
        <button class="btn small" data-action="ics" data-id="${esc(p.account.id)}">Apple Calendar</button></div>
    </div>`).join('')}
    <p class="note" style="margin-top:8px">Payments count once the card's CSV with them is imported. Google Calendar opens a filled-in event: pick your own or the shared calendar, check its notification, and save. Apple Calendar downloads a file with alerts 3 days before and on the day.</p>
  </section>` : '';

  const alertCard = `<section class="card span-12"><div class="card-head"><h2>Alerts</h2><span class="badge ${al.length ? 'warn' : 'ok'}">${al.length || 'None'}</span></div>
    ${al.length ? `<ul class="list">${al.map((a) => `<li class="alert-item"><span class="badge ${a.kind === 'unreconciled' || a.kind === 'overdue' ? 'bad' : 'warn'}">${esc(a.tag)}</span>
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
    + `<div class="grid">${accountsCard}${budgetCard}${flowCard}${al.length ? alertCard : ''}${payCard}${spendCard}${recentCard}${nearCard}${holderCard}${al.length ? '' : alertCard}</div>`;
}

export function bind(root, c) {
  root.addEventListener('click', (e) => {
    const ics = e.target.closest('[data-action="ics"],[data-action="ics-all"]');
    if (!ics) return;
    const pays = cardPayments(c.data, c.today).filter((p) => p.state !== 'paid' && p.days >= 0);
    const pick = ics.dataset.action === 'ics' ? cardPayments(c.data, c.today).filter((p) => p.account.id === ics.dataset.id) : pays;
    if (!pick.length) { c.toast('Nothing left to remind you about. Every card here is paid or past due.'); return; }
    const file = pick.length === 1 ? `ledgey-${pick[0].account.code || 'card'}-${pick[0].dueDate}.ics` : `ledgey-card-payments-${c.today}.ics`;
    download(file, buildICS(pick.map(reminder)), 'text/calendar');
    c.toast(`Downloaded ${file}. Open it to add ${plural(pick.length, 'due date')} to your calendar.`);
  });
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action="pick"],[data-action="donut-pick"]');
    if (!el) return;
    const id = el.dataset.id || null;
    selected = id && id !== selected ? id : null;
    c.rerender();
  });
}
