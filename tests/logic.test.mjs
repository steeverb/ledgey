// Tests for the parts of Ledgey that don't need a browser.
// Run with: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCSV, parseAmount, parseDate, detectLayout, readRows } from '../js/csv.js';
import { emptyData, statementChecks, monthTotals, netWorth, budgetStatus, alerts, traceLine, categorize, accountStatus } from '../js/model.js';
import { previewImport, commitImport } from '../js/importer.js';
import { findAmounts, findPeriod, matchLabel, toStoredBalance } from '../js/statement.js';
import { readQuestion, readPeriod, answer, cleanIntent } from '../js/ask.js';
import { buildSample, sampleCSV } from '../js/sample.js';
import { addMonths, monthOf } from '../js/util.js';

const TODAY = '2026-12-05';

function sampleData() {
  const d = emptyData();
  const b = buildSample(TODAY, d.categories);
  d.accounts = b.accounts; d.batches = b.batches; d.transactions = b.transactions; d.balances = b.balances;
  for (const c of b.categories) d.categories[d.categories.findIndex((x) => x.id === c.id)] = c;
  return d;
}

test('parseCSV handles quotes, commas, CRLF and a BOM', () => {
  const rows = parseCSV('﻿a,b,c\r\n1,"x, y","he said ""hi"""\r\n\r\n2,,3\n');
  assert.deepEqual(rows, [['a', 'b', 'c'], ['1', 'x, y', 'he said "hi"'], ['2', '', '3']]);
});

test('parseAmount reads the formats banks use', () => {
  assert.equal(parseAmount('$1,234.56'), 1234.56);
  assert.equal(parseAmount('-64.12'), -64.12);
  assert.equal(parseAmount('(12.00)'), -12);
  assert.equal(parseAmount('12.00-'), -12);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
});

test('parseDate reads US and ISO dates and rejects bad ones', () => {
  assert.equal(parseDate('10/08/2026', 'MM/DD/YYYY'), '2026-10-08');
  assert.equal(parseDate('1/2/26', 'MM/DD/YY'), '2026-01-02');
  assert.equal(parseDate('2026-10-08', 'MM/DD/YYYY'), '2026-10-08');
  assert.equal(parseDate('08/10/2026', 'DD/MM/YYYY'), '2026-10-08');
  assert.equal(parseDate('02/30/2026', 'MM/DD/YYYY'), null);
});

test('Chase card and Chase checking layouts are recognized', () => {
  const card = parseCSV('Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n10/08/2026,10/09/2026,TRADER JOES #546,Groceries,Sale,-64.12,\n');
  assert.equal(detectLayout(card[0]).id, 'chase-card');
  const bank = parseCSV('Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,10/05/2026,CON ED,-120.00,ACH_DEBIT,5000.00,,\n');
  const layout = detectLayout(bank[0]);
  assert.equal(layout.id, 'chase-bank');
  const recs = readRows(bank, layout);
  assert.equal(recs[0].row, 2);
  assert.equal(recs[0].amount, -120);
  assert.equal(recs[0].balance, 5000);
});

test('import preview finds new rows, skips duplicates, and numbers rows by file line', () => {
  const d = emptyData();
  d.accounts.push({ id: 'a1', name: 'Freedom', kind: 'credit', code: 'FRE' });
  const csv = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n'
    + '10/08/2026,10/09/2026,TRADER JOES #546,Groceries,Sale,-64.12,\n'
    + '10/08/2026,10/09/2026,TRADER JOES #546,Groceries,Sale,-64.12,\n'
    + '10/05/2026,10/06/2026,Payment Thank You,,Payment,1127.61,\n'
    + 'bad date,10/06/2026,X,,Sale,-1.00,\n';
  const p = previewImport(d, { accountId: 'a1', fileName: 'oct.csv', fileHash: 'h1', text: csv });
  assert.equal(p.counts.new, 3, 'two identical purchases on one day both count');
  assert.equal(p.counts.error, 1);
  assert.equal(p.items[0].categoryId, 'groceries', 'Chase category maps to Groceries');
  assert.equal(p.items[2].categoryId, 'transfers', 'card payment is a transfer');
  const out = commitImport(d, p, { holder: 'me', now: '2026-10-10T00:00:00Z' });
  assert.equal(out.batch.id, 'FRE-2026-10');
  assert.deepEqual(out.transactions.map((t) => t.row), [2, 3, 4]);
  d.batches.push(out.batch); d.transactions.push(...out.transactions);
  const again = previewImport(d, { accountId: 'a1', fileName: 'oct.csv', fileHash: 'h1', text: csv });
  assert.equal(again.counts.new, 0);
  assert.equal(again.counts.duplicate, 3);
  assert.ok(again.sameFile);
});

test('running balance column becomes a closing balance hint from the right row', () => {
  const d = emptyData();
  d.accounts.push({ id: 'c', name: 'Checking', kind: 'checking', code: 'CHK' });
  const csv = 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\n'
    + 'DEBIT,10/30/2026,LATE,-10.00,ACH_DEBIT,990.00,,\n'
    + 'DEBIT,10/30/2026,EARLIER SAME DAY,-20.00,ACH_DEBIT,1000.00,,\n'
    + 'CREDIT,10/01/2026,PAYROLL,1020.00,ACH_CREDIT,1020.00,,\n';
  const p = previewImport(d, { accountId: 'c', fileName: 'x.csv', text: csv });
  assert.deepEqual(p.balanceHint, { asOf: '2026-10-30', amount: 990, row: 2 });
});

test('sample data: statements tie except the planted gap, which is flagged once', () => {
  const d = sampleData();
  const fre = statementChecks(d, 's-fre');
  const off = fre.filter((c) => c.status === 'off');
  assert.equal(off.length, 1, 'exactly one Freedom month is off');
  assert.ok(Math.abs(off[0].diff) > 0);
  for (const id of ['s-chk', 's-sav', 's-sap', 's-amz']) {
    const checks = statementChecks(d, id);
    assert.ok(checks.length >= 4, `${id} has statements`);
    assert.ok(checks.every((c) => c.status === 'ties'), `${id} ties every month`);
  }
  const month = addMonths(monthOf(TODAY), -1);
  assert.ok(alerts(d, off[0].month).some((a) => a.kind === 'unreconciled'));
  assert.match(traceLine(d, month), /rows from \d+ files in/);
  assert.equal(accountStatus(d, 's-chk', month).code, 'ties');
});

test('sample data: monthly totals land near $10K in and $8K out, transfers excluded', () => {
  const d = sampleData();
  const month = addMonths(monthOf(TODAY), -1);
  const t = monthTotals(d, month);
  assert.ok(t.income > 9800 && t.income < 9900, `income ${t.income}`);
  assert.ok(t.spend > 6000 && t.spend < 9500, `spend ${t.spend}`);
  assert.ok(!t.byCategory.some((x) => x.category.id === 'transfers'));
});

test('net worth adds assets and subtracts card debt', () => {
  const d = sampleData();
  const month = addMonths(monthOf(TODAY), -1);
  const nw = netWorth(d, month);
  assert.ok(nw.debt > 0);
  assert.equal(Math.round((nw.assets - nw.debt) * 100), Math.round(nw.total * 100));
  assert.ok(nw.total > 300000);
});

test('budgets compute state', () => {
  const d = sampleData();
  const b = budgetStatus(d, addMonths(monthOf(TODAY), -1));
  assert.ok(b.rows.length >= 8);
  assert.ok(b.rows.every((r) => ['ok', 'warn', 'over'].includes(r.state)));
});

test('rules beat the bank category', () => {
  const d = emptyData();
  d.rules.unshift({ id: 'x', match: 'whole foods', categoryId: 'dining' });
  assert.equal(categorize(d, 'WHOLE FOODS MKT #10234', 'Groceries'), 'dining');
  assert.equal(categorize(d, 'KEY FOOD', 'Groceries'), 'groceries');
  assert.equal(categorize(d, 'SOMETHING', ''), 'uncategorized');
});

test('statement reader finds labeled balances and the period', () => {
  const lines = [
    { page: 1, text: 'ACCOUNT SUMMARY' },
    { page: 1, text: 'Opening/Closing Date 09/14/26 - 10/13/26' },
    { page: 1, text: 'Previous Balance $1,127.61' },
    { page: 1, text: 'Payment, Credits -$1,127.61' },
    { page: 1, text: 'Purchases +$842.19' },
    { page: 1, text: 'New Balance $842.19' },
    { page: 2, text: 'Total fees charged this period $0.00' },
  ];
  const c = findAmounts(lines);
  const closing = c.find((x) => x.key === 'new balance');
  assert.equal(closing.amount, 842.19);
  assert.equal(c.find((x) => x.key === 'payment credits').amount, -1127.61);
  assert.deepEqual(findPeriod(lines).start, '2026-09-14');
  assert.deepEqual(findPeriod(lines).end, '2026-10-13');
  assert.equal(matchLabel(c, 'new balance').amount, 842.19);
  assert.equal(toStoredBalance('credit', 842.19), -842.19);
  const words = [{ page: 1, text: 'Statement Period: September 1, 2026 through September 30, 2026' }, { page: 1, text: 'Ending Balance 23,410.07' }];
  assert.equal(findPeriod(words).end, '2026-09-30');
  assert.equal(matchLabel(findAmounts(words), 'ending balance').amount, 23410.07);
});

test('questions are read into intents', () => {
  const d = sampleData();
  const cur = '2026-11';
  assert.deepEqual(readPeriod('last month', cur), { from: '2026-10', to: '2026-10' });
  assert.deepEqual(readPeriod('in the last 3 months', cur), { from: '2026-09', to: '2026-11' });
  assert.deepEqual(readPeriod('in december', cur), { from: '2025-12', to: '2025-12' });
  assert.equal(readQuestion("What's my cash flow looking like?", d, cur).type, 'cashflow');
  const q = readQuestion('How much did we spend on dining last month?', d, cur);
  assert.equal(q.type, 'spending'); assert.equal(q.category, 'dining'); assert.equal(q.from, '2026-10');
  assert.equal(readQuestion('Am I over budget this month?', d, cur).type, 'budget');
  assert.equal(readQuestion("What's our net worth?", d, cur).type, 'networth');
  assert.equal(readQuestion('What were my biggest expenses in the last 3 months?', d, cur).type, 'top');
  const m = readQuestion('How much did I spend at trader joe this year?', d, cur);
  assert.equal(m.merchant, "trader joe");
});

test('answers carry figures and links back to rows', () => {
  const d = sampleData();
  const cur = addMonths(monthOf(TODAY), -1);
  const a = answer(readQuestion("What's my cash flow looking like?", d, cur), d);
  assert.match(a.lead, /took in \$/);
  assert.match(a.link, /^#\/transactions\?from=/);
  const s = answer(readQuestion('How much did we spend on groceries last month?', d, cur), d);
  assert.match(s.figure, /^\$/);
  assert.equal(answer({ type: 'help', from: cur, to: cur }, d).rows.length, 6);
});

test('model output is cleaned before use', () => {
  const d = sampleData();
  const i = cleanIntent({ type: 'drop tables', category: 'nope', from: '2099-01', to: 'x' }, d, '2026-11');
  assert.equal(i.type, 'help');
  assert.equal(i.category, null);
  assert.equal(i.to, '2026-11');
  assert.ok(i.from <= i.to);
});

test('sample CSVs round-trip through the importer', () => {
  const d = sampleData();
  const month = addMonths(monthOf(TODAY), -2);
  const text = sampleCSV(d, 's-sap', month);
  const fresh = emptyData();
  fresh.accounts.push({ id: 'z', name: 'Sapphire', kind: 'credit', code: 'SAP' });
  const p = previewImport(fresh, { accountId: 'z', fileName: 'x.csv', text });
  assert.equal(p.layout.id, 'chase-card');
  assert.equal(p.counts.error, 0);
  assert.equal(p.counts.new, d.transactions.filter((t) => t.accountId === 's-sap' && monthOf(t.date) === month).length);
});

test('shared rows are their own cardholder group', async () => {
  const { HOLDERS, txInMonth, totals } = await import('../js/model.js');
  assert.equal(HOLDERS.shared, 'Shared');
  const d = emptyData();
  d.accounts.push({ id: 'j', name: 'Joint', kind: 'checking', code: 'JNT', owner: 'shared' });
  const csv = 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,10/05/2026,KEY FOOD,-50.00,DEBIT_CARD,950.00,,\n';
  const p = previewImport(d, { accountId: 'j', fileName: 'j.csv', text: csv });
  d.transactions.push(...commitImport(d, p, { holder: 'shared' }).transactions);
  assert.equal(totals(d, txInMonth(d, '2026-10', { holder: 'shared' })).spend, 50);
  assert.equal(totals(d, txInMonth(d, '2026-10', { holder: 'me' })).spend, 0);
});

test('Update balances: card amounts are stored as owed, typed ones replace, file ones are kept', async () => {
  const { typedBalanceUpdates } = await import('../js/model.js');
  const d = emptyData();
  d.accounts.push({ id: 'k', name: 'Card', kind: 'credit' }, { id: 'r', name: '401k', kind: 'retirement' }, { id: 'c', name: 'Chk', kind: 'checking' }, { id: 's', name: 'Sav', kind: 'savings' });
  d.balances.push(
    { id: 'old', accountId: 'r', periodEnd: '2026-11-30', closing: 100, source: { kind: 'manual' } },
    { id: 'pdf', accountId: 'c', periodEnd: '2026-11-30', closing: 5, source: { kind: 'pdf', file: 'x.pdf', page: 1 } },
  );
  const { save, kept } = typedBalanceUpdates(d, '2026-11-30', { k: '842.19', r: '250000', c: '9', s: '', nope: '1' });
  assert.deepEqual(kept, ['c']);
  assert.equal(save.length, 2);
  assert.equal(save.find((b) => b.accountId === 'k').closing, -842.19);
  const r = save.find((b) => b.accountId === 'r');
  assert.equal(r.id, 'old'); assert.equal(r.closing, 250000);
});
