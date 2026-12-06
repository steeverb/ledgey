// Accounts: one labeled section per account, with its status against its statement.

import { esc, money, dateLabelLong, uid, plural } from '../util.js';
import { GROUPS, ACCOUNT_KINDS, accountLabel, accountStatus, balanceAt, HOLDERS } from '../model.js';
import { head, trace, statusBadge } from './parts.js';
import { accountCode } from '../importer.js';

export const title = 'Accounts';

export function addAccountForm(data, { compact = false } = {}) {
  return `<form class="form" data-form="new-account" ${compact ? '' : 'style="margin-top:10px"'}>
    <label>Institution<input name="institution" placeholder="e.g. Chase" required></label>
    <label>Account name<input name="name" placeholder="e.g. Sapphire Preferred" required></label>
    <label>Type<select name="kind">${Object.entries(ACCOUNT_KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
    <label>Last four digits<input name="mask" inputmode="numeric" maxlength="4" pattern="\\d{4}" placeholder="Optional"></label>
    <label>Owner<select name="owner">${Object.entries(HOLDERS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <button class="btn primary">Add account</button>
  </form>
  <p class="note" style="margin-top:8px">Ledgey only keeps the last four digits. Never type a full account number.</p>`;
}

export async function createAccount(c, form) {
  const fd = new FormData(form);
  const acct = {
    id: uid('a'),
    institution: String(fd.get('institution')).trim(),
    name: String(fd.get('name')).trim(),
    kind: fd.get('kind'),
    mask: String(fd.get('mask') || '').replace(/\D/g, '').slice(-4),
    owner: fd.get('owner') || 'me',
  };
  acct.code = accountCode(acct);
  await c.store.put('accounts', acct);
  return acct;
}

export function render(c) {
  const { data, month } = c;
  const rowAccts = data.accounts.filter((a) => ACCOUNT_KINDS[a.kind]?.hasRows);
  const statuses = new Map(data.accounts.map((a) => [a.id, accountStatus(data, a.id, month)]));
  const tie = rowAccts.filter((a) => statuses.get(a.id).code === 'ties').length;
  const summary = data.accounts.length
    ? `${plural(data.accounts.length, 'account')}. ${tie} of ${rowAccts.length} transaction ${rowAccts.length === 1 ? 'account ties' : 'accounts tie'} to a statement for this month or the latest one on file. Every figure in Ledgey is a sum of rows from these accounts.`
    : 'No accounts yet. Add one for each checking account, savings account, card, retirement plan and brokerage account you want to track.';

  const groups = GROUPS.map((g) => {
    const list = data.accounts.filter((a) => (ACCOUNT_KINDS[a.kind]?.group || 'cash') === g.id);
    if (!list.length) return '';
    return `<section class="card"><h2>${esc(g.title)}</h2>${list.map((a) => {
      const st = statuses.get(a.id);
      const bal = balanceAt(data, a.id, month);
      const owed = a.kind === 'credit';
      return `<div class="acct-card">
        <div class="grow"><a href="#/account/${esc(a.id)}"><b>${esc(accountLabel(a))}</b></a>
          <div class="small muted">${esc(ACCOUNT_KINDS[a.kind]?.label)}${a.mask ? ' · ' + esc(a.mask) : ''} · ${esc(a.code || '')} · ${esc(HOLDERS[a.owner] || 'Me')}</div>
          <div class="small">${statusBadge(st)} <span class="muted">${ACCOUNT_KINDS[a.kind]?.hasRows ? plural(st.rowCount, 'row') : ''}</span></div></div>
        <div class="bal"><div class="num"><b>${bal ? money(owed ? -bal.amount : bal.amount) : '—'}</b>${owed && bal ? ' <span class="muted small">owed</span>' : ''}</div>
          <div class="small muted">${bal ? 'as of ' + esc(dateLabelLong(bal.snapshot.periodEnd)) : 'No balance yet'}</div>
          <a class="btn small" style="margin-top:6px" href="#/account/${esc(a.id)}">Open</a></div>
      </div>`;
    }).join('')}</section>`;
  }).join('');

  return head('Accounts', esc(summary), data.accounts.length ? '<a class="btn" href="#/balances">Update balances</a>' : '')
    + (data.transactions.length ? trace(c) : '')
    + groups
    + `<details class="card" ${data.accounts.length ? '' : 'open'}><summary><b>Add an account</b></summary>${addAccountForm(data)}</details>`;
}

export function bind(root, c) {
  root.querySelector('[data-form="new-account"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const acct = await createAccount(c, e.target);
    c.toast(`Added ${accountLabel(acct)}.`);
    c.rerender();
  });
}
