// Net worth: cash, cards, retirement and investments, from statement balances.

import { esc, money, monthName, dateLabelLong } from '../util.js';
import { netWorth, netWorthTrend, accountLabel, ACCOUNT_KINDS } from '../model.js';
import { line, stack } from '../charts.js';
import { head } from './parts.js';

export const title = 'Net worth';

function srcLine(bal) {
  if (!bal) return 'No balance on file';
  const s = bal.snapshot.source || {};
  const where = s.kind === 'pdf' ? `${s.file}, page ${s.page}` : s.kind === 'csv' ? `${s.batchId} · row ${s.row}` : 'Typed in';
  return `${where} · as of ${dateLabelLong(bal.snapshot.periodEnd)}${bal.carried ? ' (latest on file)' : ''}`;
}

export function render(c) {
  const { data, month } = c;
  if (!data.accounts.length) {
    return head('Net worth') + '<section class="card empty"><p class="muted">Add accounts and their statement balances to see net worth.</p><div class="row"><a class="btn primary" href="#/accounts">Add an account</a></div></section>';
  }
  const nw = netWorth(data, month);
  const tr = netWorthTrend(data, month, 6);
  const prev = tr[tr.length - 2]?.total ?? 0;
  const delta = nw.total - prev;
  const allCarried = nw.groups.every((grp) => grp.accounts.every((a) => !a.balance || a.balance.carried));
  const g = (id) => nw.groups.find((x) => x.id === id);

  const parts = [
    { value: g('cash').total, color: '#12c46c', label: 'Cash' },
    { value: g('retirement').total, color: '#0b5cad', label: 'Retirement' },
    { value: g('investment').total, color: '#7c4dff', label: 'Investments' },
  ];

  const groups = nw.groups.filter((x) => x.accounts.length).map((grp) => `<section class="card">
    <div class="card-head"><h2>${esc(grp.title)}</h2><span class="num"><b>${money(grp.id === 'credit' ? -grp.total : grp.total)}</b>${grp.id === 'credit' ? ' <span class="muted small">owed</span>' : ''}</span></div>
    ${grp.accounts.map((a) => {
      const owed = a.account.kind === 'credit';
      const v = a.balance ? (owed ? -a.balance.amount : a.balance.amount) : null;
      const ch = a.change == null ? '' : (owed ? -a.change : a.change);
      return `<div class="acct-card">
        <div class="grow"><a href="#/account/${esc(a.account.id)}"><b>${esc(accountLabel(a.account))}</b></a>
          <div class="small muted">${esc(ACCOUNT_KINDS[a.account.kind]?.label || '')}${a.account.mask ? ' · ' + esc(a.account.mask) : ''}</div>
          <div class="src">${esc(srcLine(a.balance))}</div></div>
        <div class="bal"><div class="num"><b>${v == null ? '—' : money(v)}</b></div>
          ${ch !== '' ? `<div class="small num ${owed ? (ch > 0 ? 'neg' : 'pos') : (ch >= 0 ? 'pos' : 'neg')}">${money(ch, { sign: true })} vs last month</div>` : ''}</div>
      </div>`;
    }).join('')}
  </section>`).join('');

  return head('Net worth', `End of ${monthName(month)} ${month.slice(0, 4)}`, '<a class="btn" href="#/balances">Update balances</a>')
    + `<div class="grid" style="margin-top:12px">
      <section class="card span-5"><div class="card-head"><h2>Net worth</h2><span class="muted">${monthName(month)}</span></div>
        <div class="big">${money(nw.total)}</div>
        ${allCarried ? `<div class="small muted">No ${monthName(month)} statements yet. These are the latest balances on file.</div>`
          : `<div class="small ${delta >= 0 ? 'pos' : 'neg'}">${money(delta, { sign: true })} from ${monthName(tr[tr.length - 2].month)}</div>`}
        <h3 style="margin-top:16px">Where it sits</h3>${stack(parts)}
        ${parts.map((p) => `<div class="kv"><span class="k"><span class="dot" style="background:${p.color}"></span> ${p.label}</span><span class="num">${money(p.value)}</span></div>`).join('')}
        <div class="kv total"><span>Total assets</span><span class="num">${money(nw.assets)}</span></div>
        <div class="kv"><span class="k">Credit card debt</span><span class="num neg">${money(nw.debt)}</span></div>
      </section>
      <section class="card span-7"><div class="card-head"><h2>Six months</h2><span class="muted">month-end</span></div>${line(tr.map((x) => ({ label: monthName(x.month).slice(0, 3), value: x.total })))}</section>
    </div>
    <div style="margin-top:16px">${groups}</div>
    <p class="note" style="margin-top:12px">Each balance is a month-end statement figure. Retirement and brokerage balances move with the market, so the change mixes growth and contributions.</p>`;
}
