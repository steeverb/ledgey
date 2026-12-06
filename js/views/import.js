// Import: bring in a CSV of transactions or a PDF statement's balance.
// Files are read in this browser and never uploaded.

import { esc, money, dateLabel, dateLabelLong, sha256, uid, plural, monthOf, cents } from '../util.js';
import { byId, accountLabel, ACCOUNT_KINDS, accountHasRows, HOLDERS } from '../model.js';
import { parseCSV, guessLayout, DATE_FORMATS, headerSignature } from '../csv.js';
import { previewImport, commitImport, accountCode } from '../importer.js';
import { findAmounts, findPeriod, matchLabel, toStoredBalance, findDueDate, findMinimum } from '../statement.js';
import { head, accountOptions, holderOptions } from './parts.js';
import { addAccountForm, createAccount } from './accounts.js';

export const title = 'Import';

// What the import screen is in the middle of. Lives until you leave or finish.
let st = { step: 'choose' };
function reset() { st = { step: 'choose' }; }

function stepper() {
  const steps = [['choose', '1. Choose a file'], ['map', '2. Match columns'], ['preview', '3. Check and import']];
  if (st.kind === 'pdf') steps.splice(1, 2, ['pdf', '2. Confirm the balance']);
  const order = steps.map((s) => s[0]);
  const at = order.indexOf(st.step);
  return `<div class="steps">${steps.map(([id, label], i) => `<span class="${i === at ? 'on' : ''}">${label}</span>`).join('')}</div>`;
}

function chooseHtml(c) {
  const { data } = c;
  const acctParam = c.params.get('acct');
  if (!data.accounts.length) {
    return `<section class="card"><h2>First, add the account this file belongs to</h2>${addAccountForm(data)}</section>`;
  }
  return `<section class="card">${stepper()}
    <form class="form" data-form="choose">
      <label>Account<select name="accountId" required>${accountOptions(data, st.accountId || acctParam || data.accounts[0].id)}</select></label>
      <label>Cardholder for new rows<select name="holder">${holderOptions(st.holder || byId(data.accounts, st.accountId || acctParam || data.accounts[0].id)?.owner || data.settings.defaultHolder || 'me')}</select></label>
    </form>
    <div class="drop" data-drop style="margin-top:14px">
      <p><b>Drop a CSV or PDF statement here</b></p>
      <p class="muted small">or</p>
      <label class="btn primary">Choose a file<input type="file" accept=".csv,.pdf,text/csv,application/pdf" data-file hidden></label>
      <p class="note" style="margin-top:12px">CSV files add transaction rows. PDF statements add one balance, which Ledgey checks the rows against. The file is read on this device and is not uploaded.</p>
    </div>
    ${st.error ? `<div class="notice bad" style="margin-top:12px">${esc(st.error)}</div>` : ''}
  </section>
  <details class="card"><summary><b>Add another account</b></summary>${addAccountForm(data)}</details>`;
}

function mapHtml(c) {
  const g = st.layout;
  const opts = (sel) => `<option value="">Not in this file</option>` + st.headers.map((h) => `<option ${h === sel ? 'selected' : ''}>${esc(h)}</option>`).join('');
  return `<section class="card">${stepper()}
    <h2>Which column is which?</h2>
    <p class="muted">Ledgey hasn't seen this layout for ${esc(accountLabel(st.account))}. Match the columns once and it remembers them for next month.</p>
    <form class="form" data-form="map" style="margin-top:12px">
      <label>Date<select name="date" required>${opts(g.map.date)}</select></label>
      <label>Date is written as<select name="dateFormat">${DATE_FORMATS.map((f) => `<option ${f === g.dateFormat ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
      <label>Description<select name="description" required>${opts(g.map.description)}</select></label>
      <label>Amount (one column)<select name="amount">${opts(g.map.amount)}</select></label>
      <label>Or money out column<select name="debit">${opts(g.map.debit)}</select></label>
      <label>And money in column<select name="credit">${opts(g.map.credit)}</select></label>
      <label>Bank's category (optional)<select name="category">${opts(g.map.category)}</select></label>
      <label>Running balance (optional)<select name="balance">${opts(g.map.balance)}</select></label>
      <label class="check" style="flex-direction:row"><input type="checkbox" name="flip" ${g.flip ? 'checked' : ''}> Purchases show as positive numbers</label>
      <div class="row"><button class="btn primary">Preview</button><button type="button" class="btn" data-action="cancel">Cancel</button></div>
    </form>
    <h3 style="margin-top:18px">First rows of the file</h3>
    <div class="table-wrap"><table><thead><tr>${st.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${st.sample.map((r) => `<tr>${st.headers.map((_, i) => `<td class="small">${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </section>`;
}

function previewHtml(c) {
  const p = st.preview;
  const acct = p.account;
  const owed = acct.kind === 'credit';
  const mismatch = (p.layout.id === 'chase-card' && acct.kind !== 'credit') || (p.layout.id === 'chase-bank' && acct.kind === 'credit');
  const rows = p.items.slice(0, 400);
  return `<section class="card">${stepper()}
    <h2>${esc(p.fileName)}</h2>
    <p class="muted">${esc(p.layout.name)} layout · into ${esc(accountLabel(acct))}${p.period ? ` · ${esc(dateLabel(p.period.start))} to ${esc(dateLabelLong(p.period.end))}` : ''}</p>
    <div class="stack-v" style="margin-top:10px">
      ${mismatch ? `<div class="notice warn">This looks like a ${p.layout.id === 'chase-card' ? 'credit card' : 'bank account'} file, but ${esc(accountLabel(acct))} is set up as a ${esc(ACCOUNT_KINDS[acct.kind].label.toLowerCase())}. Check you picked the right account.</div>` : ''}
      ${p.sameFile ? `<div class="notice warn">This exact file was imported before, as ${esc(p.sameFile.id)}. Its rows show as already in Ledgey.</div>` : ''}
      <div class="notice ${p.counts.error ? 'warn' : 'good'}">${plural(p.counts.new, 'new row')} to import${p.counts.duplicate ? `, ${p.counts.duplicate} already in Ledgey (skipped)` : ''}${p.counts.error ? `, ${plural(p.counts.error, 'row')} Ledgey can't read (skipped)` : ''}.</div>
      ${p.balanceHint ? `<label class="check"><input type="checkbox" data-use-balance checked> Record the closing balance of ${money(owed ? -p.balanceHint.amount : p.balanceHint.amount)} on ${esc(dateLabelLong(p.balanceHint.asOf))}, from row ${p.balanceHint.row}'s running balance</label>` : ''}
    </div>
    <div class="row" style="margin:14px 0"><button class="btn primary" data-action="commit" ${p.counts.new || p.balanceHint ? '' : 'disabled'}>Import ${plural(p.counts.new, 'row')}</button>
      <button class="btn" data-action="remap">Change column matching</button><button class="btn" data-action="cancel">Cancel</button></div>
    <div class="table-wrap"><table><thead><tr><th>Row</th><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th>Status</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.status === 'duplicate' ? 'dup' : r.status === 'error' ? 'err' : ''}">
      <td class="mono">${r.row}</td><td>${esc(r.date ? dateLabel(r.date) : '')}</td><td>${esc(r.description)}</td>
      <td class="small">${esc(byId(c.data.categories, r.categoryId)?.name || '')}</td>
      <td class="num">${r.amount != null ? esc(money(r.amount)) : ''}</td>
      <td class="small">${r.status === 'new' ? 'New' : esc(r.reason)}</td></tr>`).join('')}</tbody></table></div>
    ${p.items.length > 400 ? `<p class="note">Showing the first 400 of ${p.items.length} rows.</p>` : ''}
  </section>`;
}

function pdfHtml(c) {
  const acct = st.account;
  const owed = acct.kind === 'credit';
  const rows = accountHasRows(acct);
  const show = (v) => money(owed ? -toStoredBalance('credit', v) : v);
  const list = st.candidates.slice(0, 80);
  const chosen = st.candidates[st.closingIdx];
  return `<section class="card">${stepper()}
    <h2>${esc(st.fileName)}</h2>
    <p class="muted">${plural(st.pageCount, 'page')} · balance for ${esc(accountLabel(acct))}</p>
    ${st.sameFile ? `<div class="notice warn" style="margin-top:10px">This exact file was imported before, as ${esc(st.sameFile.id)}.</div>` : ''}
    ${st.matched ? `<div class="notice good" style="margin-top:10px">Found "${esc(chosen.label)}" where it was last time. Check the number against your statement, then save.</div>`
      : `<div class="notice" style="margin-top:10px">Pick the statement's closing balance below${rows ? ', and its opening balance if it shows one' : ''}. Ledgey remembers the label and finds it on next month's statement.</div>`}
    <form data-form="pdf" style="margin-top:14px">
      <div class="form">
        <label>Statement start<input type="date" name="periodStart" value="${esc(st.period?.start || '')}"></label>
        <label>Statement end<input type="date" name="periodEnd" value="${esc(st.period?.end || '')}" required></label>
      </div>
      ${st.period?.text ? `<p class="note">Dates read from: "${esc(st.period.text)}"</p>` : ''}
      ${owed ? `<div class="form" style="margin-top:10px">
        <label>Payment due date<input type="date" name="dueDate" value="${esc(st.due?.date || '')}"></label>
      </div>
      ${st.due?.text ? `<p class="note">Due date read from: "${esc(st.due.text)}"</p>` : ''}` : ''}
      ${chosen ? `<h3 style="margin-top:14px">Closing balance: ${esc(show(chosen.amount))}</h3><div class="snippet">Page ${chosen.page}: ${esc(chosen.text)}</div>` : ''}
      <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Closing</th>${rows ? '<th>Opening</th>' : ''}${owed ? '<th>Minimum</th>' : ''}<th>Label</th><th class="num">Amount</th><th>Page</th></tr></thead>
      <tbody>${list.map((k, i) => `<tr>
        <td><input type="radio" name="closing" value="${i}" ${i === st.closingIdx ? 'checked' : ''} aria-label="Use as closing balance"></td>
        ${rows ? `<td><input type="radio" name="opening" value="${i}" ${i === st.openingIdx ? 'checked' : ''} aria-label="Use as opening balance"></td>` : ''}
        ${owed ? `<td><input type="radio" name="minimum" value="${i}" ${i === st.minIdx ? 'checked' : ''} aria-label="Use as minimum payment"></td>` : ''}
        <td>${esc(k.label)}</td><td class="num">${esc(money(k.amount))}</td><td class="small">${k.page}</td></tr>`).join('')}
        ${rows ? `<tr><td></td><td><input type="radio" name="opening" value="" ${st.openingIdx == null ? 'checked' : ''} aria-label="No opening balance"></td>${owed ? '<td></td>' : ''}<td class="muted" colspan="3">No opening balance on this statement</td></tr>` : ''}
        ${owed ? `<tr><td></td>${rows ? '<td></td>' : ''}<td><input type="radio" name="minimum" value="" ${st.minIdx == null ? 'checked' : ''} aria-label="No minimum payment"></td><td class="muted" colspan="3">No minimum payment on this statement</td></tr>` : ''}
      </tbody></table></div>
      ${st.candidates.length > 80 ? '<p class="note">Showing the first 80 amounts in the file. The balance is usually on page 1.</p>' : ''}
      ${!st.candidates.length ? '<div class="notice warn">Ledgey found no amounts in this PDF. A scanned statement has no text to read; download the statement from the bank instead, or type the balance on the account page.</div>' : ''}
      <div class="row" style="margin-top:14px"><button class="btn primary" ${chosen ? '' : 'disabled'}>Save balance</button><button type="button" class="btn" data-action="cancel">Cancel</button></div>
    </form>
    <p class="note" style="margin-top:10px">${owed ? 'Card statements print what you owe as a positive number. Ledgey stores it as money owed.' : ''}</p>
  </section>`;
}

export function render(c) {
  let body;
  if (st.step === 'map') body = mapHtml(c);
  else if (st.step === 'preview') body = previewHtml(c);
  else if (st.step === 'pdf') body = pdfHtml(c);
  else body = chooseHtml(c);
  return head('Import', 'Bring in CSVs and statements you downloaded from your banks.') + `<div style="margin-top:14px">${body}</div>`;
}

async function readFile(c, file) {
  const { data } = c;
  const form = document.querySelector('[data-form="choose"]');
  const fd = new FormData(form);
  st.accountId = fd.get('accountId');
  st.holder = fd.get('holder');
  st.account = byId(data.accounts, st.accountId);
  st.fileName = file.name;
  st.error = null;
  const buf = await file.arrayBuffer();
  st.fileHash = await sha256(buf);
  c.store.askToPersist().catch(() => {});
  const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  if (isPdf) {
    st.kind = 'pdf';
    try {
      const { pdfLines } = await import('../pdfreader.js');
      const { lines, pageCount } = await pdfLines(buf);
      st.pageCount = pageCount;
      st.candidates = findAmounts(lines);
      st.period = findPeriod(lines);
      st.sameFile = data.batches.find((b) => b.fileHash === st.fileHash) || null;
      const learned = data.profiles.find((p) => p.accountId === st.accountId)?.pdf || {};
      const close = matchLabel(st.candidates, learned.closingKey);
      const open = matchLabel(st.candidates, learned.openingKey);
      st.matched = !!close;
      st.closingIdx = close ? st.candidates.indexOf(close) : null;
      st.openingIdx = open ? st.candidates.indexOf(open) : null;
      const acctNow = byId(data.accounts, st.accountId);
      if (acctNow?.kind === 'credit') {
        const min = findMinimum(st.candidates, learned.minKey);
        st.minIdx = min ? st.candidates.indexOf(min) : null;
        st.due = findDueDate(lines);
      } else { st.minIdx = null; st.due = null; }
      st.step = 'pdf';
    } catch (e) {
      console.error(e);
      st = { step: 'choose', error: `Ledgey couldn't read this PDF (${e.message}). If it's password protected, open it in Preview and export a copy without the password.` };
    }
    return;
  }
  st.kind = 'csv';
  st.text = new TextDecoder().decode(buf);
  const p = previewImport(data, { accountId: st.accountId, fileName: file.name, fileHash: st.fileHash, text: st.text });
  if (p.error) { st = { step: 'choose', error: p.error }; return; }
  if (p.needsMapping) {
    st.headers = p.headers;
    st.sample = p.sample;
    st.layout = guessLayout(p.headers);
    st.step = 'map';
    return;
  }
  st.preview = p;
  st.step = 'preview';
}

export function bind(root, c) {
  const { data, store } = c;
  const done = () => c.rerender();

  root.querySelector('[data-form="new-account"]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const acct = await createAccount(c, e.target);
    st.accountId = acct.id;
    c.toast(`Added ${accountLabel(acct)}.`);
    done();
  });

  const acctSel = root.querySelector('[data-form="choose"] [name="accountId"]');
  const holderSel = root.querySelector('[data-form="choose"] [name="holder"]');
  acctSel?.addEventListener('change', () => {
    const owner = byId(data.accounts, acctSel.value)?.owner;
    if (owner) holderSel.value = owner;
    st.accountId = acctSel.value;
    st.holder = holderSel.value;
  });
  holderSel?.addEventListener('change', () => { st.holder = holderSel.value; });

  const input = root.querySelector('[data-file]');
  input?.addEventListener('change', async () => {
    if (input.files[0]) { await readFile(c, input.files[0]); done(); }
  });
  const drop = root.querySelector('[data-drop]');
  if (drop) {
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', async (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) { await readFile(c, f); done(); }
    });
  }

  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'cancel') { reset(); done(); }
    if (a === 'remap') {
      st.headers = st.preview.headers;
      st.sample = parseCSV(st.text).slice(1, 6);
      st.layout = { ...st.preview.layout, id: 'custom', name: 'Your layout' };
      st.step = 'map';
      done();
    }
    if (a === 'commit') {
      const useBalance = !!root.querySelector('[data-use-balance]')?.checked;
      const out = commitImport(data, st.preview, { holder: st.holder || 'me', useBalance });
      const old = data.profiles.find((p) => p.accountId === st.accountId);
      out.profile = { ...out.profile, pdf: old?.pdf };
      await store.saveBundle({ batches: [out.batch], transactions: out.transactions, balances: out.balances, profiles: [out.profile] });
      const acctId = st.accountId;
      c.toast(`Imported ${plural(out.transactions.length, 'row')} as ${out.batch.id}.`);
      reset();
      c.go(`#/account/${acctId}?batch=${out.batch.id}`);
    }
  });

  root.querySelector('[data-form="map"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const map = Object.fromEntries(['date', 'description', 'amount', 'debit', 'credit', 'category', 'balance'].map((k) => [k, fd.get(k) || '']));
    if (!map.amount && !(map.debit || map.credit)) { c.toast('Pick an amount column, or the money out and money in columns.'); return; }
    const layout = { id: 'custom', name: 'Your layout', map, dateFormat: fd.get('dateFormat'), flip: !!fd.get('flip'), signature: headerSignature(st.headers) };
    st.preview = previewImport(data, { accountId: st.accountId, fileName: st.fileName, fileHash: st.fileHash, text: st.text, layout });
    st.step = 'preview';
    done();
  });

  const pdfForm = root.querySelector('[data-form="pdf"]');
  pdfForm?.addEventListener('change', (e) => {
    if (e.target.name === 'closing') { st.closingIdx = Number(e.target.value); st.matched = false; done(); }
    if (e.target.name === 'opening') st.openingIdx = e.target.value === '' ? null : Number(e.target.value);
    if (e.target.name === 'minimum') st.minIdx = e.target.value === '' ? null : Number(e.target.value);
    if (e.target.name === 'dueDate') st.due = { ...(st.due || {}), date: e.target.value };
    if (e.target.name === 'periodStart' || e.target.name === 'periodEnd') {
      st.period = { ...(st.period || {}), [e.target.name === 'periodStart' ? 'start' : 'end']: e.target.value };
    }
  });
  pdfForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(pdfForm);
    const close = st.candidates[st.closingIdx];
    const open = st.openingIdx != null ? st.candidates[st.openingIdx] : null;
    const periodEnd = fd.get('periodEnd');
    if (!close || !periodEnd) return;
    const acct = st.account;
    const month = monthOf(periodEnd);
    let id = `${accountCode(acct)}-${month}-STMT`;
    for (let n = 2; byId(data.batches, id); n++) id = `${accountCode(acct)}-${month}-STMT-${n}`;
    const batch = { id, accountId: acct.id, kind: 'pdf', fileName: st.fileName, fileHash: st.fileHash, periodStart: fd.get('periodStart') || null, periodEnd, importedAt: new Date().toISOString(), rowCount: 0 };
    const balance = {
      id: uid('b'), accountId: acct.id,
      periodStart: fd.get('periodStart') || null,
      periodEnd,
      closing: cents(toStoredBalance(acct.kind, close.amount)),
      opening: open ? cents(toStoredBalance(acct.kind, open.amount)) : null,
      source: { kind: 'pdf', batchId: id, file: st.fileName, page: close.page, label: close.label },
    };
    const minC = acct.kind === 'credit' && st.minIdx != null ? st.candidates[st.minIdx] : null;
    const dueDate = acct.kind === 'credit' ? fd.get('dueDate') : null;
    if (dueDate) balance.due = { date: dueDate, minimum: minC ? cents(Math.abs(minC.amount)) : null };
    const old = data.profiles.find((p) => p.accountId === acct.id) || { accountId: acct.id };
    const profile = { ...old, accountId: acct.id, pdf: { closingKey: close.key, openingKey: open?.key || null, minKey: minC?.key || old.pdf?.minKey || null } };
    await store.saveBundle({ batches: [batch], balances: [balance], profiles: [profile] });
    c.toast(`Saved the ${dateLabelLong(periodEnd)} balance from ${st.fileName}.`);
    reset();
    c.go(`#/account/${acct.id}?month=${month}`);
  });
}
