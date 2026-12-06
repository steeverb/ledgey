// Update balances: every account on one form, for the monthly round of
// typing in balances from statements or account websites.

import { esc, money, dateLabelLong, todayISO, monthOf, addMonths, daysInMonth, pad, plural } from '../util.js';
import { GROUPS, ACCOUNT_KINDS, accountLabel, balancesFor, typedBalanceUpdates, byId } from '../model.js';
import { head } from './parts.js';

export const title = 'Update balances';

let asOf = null; // kept while the app is open, so a half-done round keeps its date

function lastMonthEnd() {
  const m = addMonths(monthOf(todayISO()), -1);
  return `${m}-${pad(daysInMonth(m))}`;
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

function sourceWord(snap) {
  const k = snap.source?.kind;
  return k === 'pdf' ? 'statement PDF' : k === 'csv' ? 'CSV running balance' : 'typed in';
}

export function render(c) {
  const { data } = c;
  if (!data.accounts.length) {
    return head('Update balances') + '<section class="card empty"><p class="muted">Add your accounts first.</p><div class="row"><a class="btn primary" href="#/accounts">Add an account</a></div></section>';
  }
  const date = asOf || lastMonthEnd();

  const groups = GROUPS.map((g) => {
    const list = data.accounts.filter((a) => (ACCOUNT_KINDS[a.kind]?.group || 'cash') === g.id);
    if (!list.length) return '';
    return `<section class="card"><h2>${esc(g.title)}</h2>${list.map((a) => {
      const owed = a.kind === 'credit';
      const snaps = balancesFor(data, a.id);
      const last = snaps[snaps.length - 1];
      const onDate = snaps.find((s) => s.periodEnd === date);
      const fromFile = onDate && onDate.source?.kind && onDate.source.kind !== 'manual';
      const age = last ? daysBetween(last.periodEnd, date) : null;
      const lastLine = last
        ? `Last: <b>${money(owed ? -last.closing : last.closing)}</b>${owed ? ' owed' : ''} on ${esc(dateLabelLong(last.periodEnd))}, ${sourceWord(last)}`
        : 'No balance yet';
      const stale = age != null && age > 40 ? ` <span class="badge warn">${plural(age, 'day')} old</span>` : '';
      return `<div class="acct-card">
        <div class="grow"><a href="#/account/${esc(a.id)}"><b>${esc(accountLabel(a))}</b></a>
          <div class="small muted">${esc(ACCOUNT_KINDS[a.kind]?.label || '')}${a.mask ? ' · ' + esc(a.mask) : ''}</div>
          <div class="src">${lastLine}${stale}</div></div>
        ${owed ? `<div class="row" style="gap:8px">
          <label class="small muted">Payment due<input type="date" name="due-${esc(a.id)}" form="balances-form" value="${esc(onDate?.due?.date || '')}" aria-label="Payment due date for ${esc(accountLabel(a))}"></label>
          <label class="small muted">Minimum<input type="number" step="0.01" min="0" inputmode="decimal" name="min-${esc(a.id)}" form="balances-form" value="${onDate?.due?.minimum != null ? esc(String(onDate.due.minimum)) : ''}" aria-label="Minimum payment for ${esc(accountLabel(a))}" style="width:100px"></label>
        </div>` : ''}
        <div class="bal">${fromFile
          ? `<div class="small muted">From a file on this date:<br><b>${money(owed ? -onDate.closing : onDate.closing)}</b></div>`
          : `<label class="small muted">${owed ? 'Owed' : 'Balance'}<input type="number" step="0.01" inputmode="decimal" name="bal-${esc(a.id)}" form="balances-form"
              value="${onDate ? esc(String(owed ? -onDate.closing : onDate.closing)) : ''}" aria-label="${owed ? 'Amount owed' : 'Balance'} for ${esc(accountLabel(a))}" style="width:140px"></label>`}</div>
      </div>`;
    }).join('')}</section>`;
  }).join('');

  return head('Update balances', 'Type in this round of balances in one go. Leave a box empty to skip that account.')
    + `<section class="card" style="margin-top:12px">
      <form class="form" id="balances-form" data-form="balances">
        <label>Balances as of<input type="date" name="asOf" value="${esc(date)}" required></label>
        <button class="btn primary">Save balances</button>
      </form>
      <p class="note">For cards, the payment due date and minimum go with that statement and show under Card payments on the Overview. Use the statement's closing date for statement balances, or today's date for a figure from the account's website. For cards, enter the amount owed. A balance read from a file on the same date is kept, and a typed one on the same date is replaced.</p>
    </section>
    ${groups}
    <div class="row" style="margin:14px 0"><button class="btn primary" type="submit" form="balances-form">Save balances</button></div>`;
}

export function bind(root, c) {
  const { data, store } = c;
  const form = root.querySelector('[data-form="balances"]');
  if (!form) return;
  form.querySelector('[name="asOf"]').addEventListener('change', (e) => {
    asOf = e.target.value || null;
    c.rerender();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = form.querySelector('[name="asOf"]').value;
    if (!date) return;
    const entries = {};
    const field = (prefix, id) => root.querySelector(`input[name="${prefix}-${id}"]`)?.value.trim() || '';
    for (const a of data.accounts) {
      const e = { amount: field('bal', a.id), dueDate: field('due', a.id), minimum: field('min', a.id) };
      if (e.amount || e.dueDate) entries[a.id] = e;
    }
    const { save, kept, needAmount } = typedBalanceUpdates(data, date, entries);
    if (needAmount.length) {
      c.toast(`Add the balance for ${needAmount.map((id) => accountLabel(byId(data.accounts, id))).join(', ')} too. A due date goes with a statement balance.`);
      return;
    }
    if (!save.length && !kept.length) { c.toast('Nothing to save. Type a balance next to at least one account.'); return; }
    if (save.length) await store.putMany('balances', save);
    asOf = date;
    const keptNote = kept.length ? ` Kept the file balance for ${kept.map((id) => accountLabel(byId(data.accounts, id))).join(', ')}.` : '';
    c.toast(`Saved ${plural(save.length, 'balance')} as of ${dateLabelLong(date)}.${keptNote}`);
    c.rerender();
  });
}
