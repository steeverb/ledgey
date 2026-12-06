// Builds an import preview from a CSV file and turns it into records to save.
// No DOM access here, so it runs in Node tests too.

import { parseCSV, readRows, detectLayout } from './csv.js';
import { categorize, normalizeMerchant, byId } from './model.js';
import { monthOf, uid } from './util.js';

// The key used to spot a row that's already in Ledgey.
// The occurrence count keeps two real, identical purchases on one day apart.
export function rowKey(accountId, date, amount, description, occurrence) {
  return `${accountId}|${date}|${amount.toFixed(2)}|${normalizeMerchant(description)}|${occurrence}`;
}

export function accountCode(acct) {
  if (acct.code) return acct.code.toUpperCase();
  const words = String(acct.name || 'ACCT').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join('') : words[0] || 'ACCT').slice(0, 4).toUpperCase();
}

function batchId(data, acct, month) {
  const base = `${accountCode(acct)}-${month}`;
  let id = base;
  let n = 2;
  while (byId(data.batches, id)) id = `${base}-${n++}`;
  return id;
}

// Returns everything the preview screen needs. Saves nothing.
export function previewImport(data, { accountId, fileName, fileHash, text, layout: chosen }) {
  const acct = byId(data.accounts, accountId);
  const rows = parseCSV(text);
  if (rows.length < 2) return { error: 'This file has no rows after the header.' };
  const headers = rows[0].map((h) => h.trim());
  const saved = data.profiles.find((p) => p.accountId === accountId);
  const layout = chosen || detectLayout(headers, saved);
  if (!layout) return { needsMapping: true, headers, sample: rows.slice(1, 6) };

  const records = readRows(rows, layout);
  const existing = new Set(data.transactions.filter((t) => t.accountId === accountId && t.key).map((t) => t.key));
  const seen = new Map();
  const items = records.map((r) => {
    if (r.error) return { ...r, status: 'error', reason: r.error };
    const base = `${r.date}|${r.amount}|${normalizeMerchant(r.description)}`;
    const occ = (seen.get(base) || 0) + 1;
    seen.set(base, occ);
    const key = rowKey(accountId, r.date, r.amount, r.description, occ);
    const categoryId = categorize(data, r.description, r.bankCategory);
    if (existing.has(key)) return { ...r, key, categoryId, status: 'duplicate', reason: 'Already in Ledgey' };
    return { ...r, key, categoryId, status: 'new' };
  });

  const good = items.filter((i) => i.status !== 'error');
  const dates = good.map((i) => i.date).sort();
  const period = dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null;
  const sameFile = fileHash ? data.batches.find((b) => b.fileHash === fileHash) : null;

  // Bank exports with a running balance column can supply a closing balance.
  // Chase lists newest first, so take the first row in the file on the last date.
  let balanceHint = null;
  if (period && layout.map.balance) {
    const r = good.find((i) => i.date === period.end && i.balance != null);
    if (r) balanceHint = { asOf: period.end, amount: r.balance, row: r.row };
  }

  return {
    account: acct,
    layout,
    headers,
    items,
    period,
    counts: {
      new: items.filter((i) => i.status === 'new').length,
      duplicate: items.filter((i) => i.status === 'duplicate').length,
      error: items.filter((i) => i.status === 'error').length,
    },
    sameFile,
    balanceHint,
    fileName,
    fileHash,
  };
}

// Turns an accepted preview into records. The caller saves them.
export function commitImport(data, preview, { holder = 'me', useBalance = false, now = new Date().toISOString() } = {}) {
  const acct = preview.account;
  const toAdd = preview.items.filter((i) => i.status === 'new');
  const month = monthOf(preview.period?.end || now.slice(0, 10));
  const batch = {
    id: batchId(data, acct, month),
    accountId: acct.id,
    kind: 'csv',
    fileName: preview.fileName,
    fileHash: preview.fileHash || null,
    periodStart: preview.period?.start || null,
    periodEnd: preview.period?.end || null,
    importedAt: now,
    rowCount: toAdd.length,
    rowsInFile: preview.items.length,
  };
  const transactions = toAdd.map((i) => ({
    id: uid('t'),
    accountId: acct.id,
    batchId: batch.id,
    row: i.row,
    date: i.date,
    description: i.description,
    amount: i.amount,
    bankCategory: i.bankCategory || '',
    categoryId: i.categoryId,
    holder,
    key: i.key,
  }));
  const balances = [];
  if (useBalance && preview.balanceHint) {
    balances.push({
      id: uid('b'),
      accountId: acct.id,
      periodStart: null,
      periodEnd: preview.balanceHint.asOf,
      closing: preview.balanceHint.amount,
      opening: null,
      source: { kind: 'csv', batchId: batch.id, file: preview.fileName, row: preview.balanceHint.row },
    });
  }
  const profile = { accountId: acct.id, ...preview.layout };
  return { batch, transactions, balances, profile };
}
