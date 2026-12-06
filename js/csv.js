// Reading bank CSV files: parsing, built-in layouts, dates and amounts.
// No DOM access here, so it runs in Node tests too.

import { isoDate } from './util.js';

// Parses CSV text into an array of rows (arrays of strings).
// Handles quoted fields, escaped quotes, CRLF line endings and a byte order mark.
export function parseCSV(text) {
  const src = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Layouts Ledgey recognizes without asking. Chase credit card and Chase
// checking or savings exports, as Chase formats them in 2026.
export const BUILTIN_LAYOUTS = [
  {
    id: 'chase-card',
    name: 'Chase credit card',
    headers: ['Transaction Date', 'Post Date', 'Description', 'Category', 'Type', 'Amount'],
    map: { date: 'Transaction Date', description: 'Description', amount: 'Amount', category: 'Category' },
    dateFormat: 'MM/DD/YYYY',
    flip: false,
  },
  {
    id: 'chase-bank',
    name: 'Chase checking or savings',
    headers: ['Details', 'Posting Date', 'Description', 'Amount', 'Type', 'Balance'],
    map: { date: 'Posting Date', description: 'Description', amount: 'Amount', balance: 'Balance' },
    dateFormat: 'MM/DD/YYYY',
    flip: false,
  },
];

export const DATE_FORMATS = ['MM/DD/YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YY'];

function norm(h) {
  return String(h || '').trim().toLowerCase();
}

export function headerSignature(headers) {
  return headers.map(norm).filter(Boolean).join('|');
}

// Finds a saved layout for this account first, then a built-in one.
export function detectLayout(headers, savedLayout) {
  const have = new Set(headers.map(norm));
  if (savedLayout && savedLayout.signature === headerSignature(headers)) return savedLayout;
  for (const layout of BUILTIN_LAYOUTS) {
    if (layout.headers.every((h) => have.has(norm(h)))) return { ...layout, signature: headerSignature(headers) };
  }
  return null;
}

// Best guess at a mapping for an unknown file, for the column matching screen.
export function guessLayout(headers) {
  const find = (...words) => headers.find((h) => words.some((w) => norm(h).includes(w))) || '';
  const map = {
    date: find('transaction date', 'posting date', 'post date', 'date'),
    description: find('description', 'merchant', 'payee', 'name', 'memo'),
    amount: find('amount'),
    debit: '',
    credit: '',
    category: find('category'),
    balance: find('balance'),
  };
  if (!map.amount) {
    map.debit = find('debit', 'withdrawal');
    map.credit = find('credit', 'deposit');
  }
  return { id: 'custom', name: 'Your layout', map, dateFormat: 'MM/DD/YYYY', flip: false, signature: headerSignature(headers) };
}

export function parseDate(text, format) {
  const s = String(text || '').trim();
  let m;
  if (format === 'YYYY-MM-DD' || /^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    return m ? valid(+m[1], +m[2], +m[3]) : null;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return null;
  let [a, b, y] = [+m[1], +m[2], +m[3]];
  if (y < 100) y += 2000;
  if (format === 'DD/MM/YYYY') return valid(y, b, a);
  return valid(y, a, b);
}

function valid(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null;
  return isoDate(y, mo, d);
}

// "$1,234.56" -> 1234.56; "(12.00)" -> -12; "12.00-" -> -12; "" -> null
export function parseAmount(text) {
  let s = String(text ?? '').trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith('-')) { neg = true; s = s.slice(0, -1); }
  s = s.replace(/[$,\s]/g, '').replace(/^USD/i, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (s.startsWith('+')) s = s.slice(1);
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * 100) / 100;
  return neg ? -v : v;
}

// Turns parsed CSV rows into plain records using a layout.
// `row` is the line number in the file, counting the header as line 1,
// so it matches what you see when you open the file in Numbers or Excel.
export function readRows(rows, layout) {
  const [header, ...body] = rows;
  const col = (name) => (name ? header.findIndex((h) => norm(h) === norm(name)) : -1);
  const idx = {
    date: col(layout.map.date),
    description: col(layout.map.description),
    amount: col(layout.map.amount),
    debit: col(layout.map.debit),
    credit: col(layout.map.credit),
    category: col(layout.map.category),
    balance: col(layout.map.balance),
  };
  const out = [];
  body.forEach((cells, i) => {
    const row = i + 2;
    const get = (k) => (idx[k] >= 0 ? cells[idx[k]] ?? '' : '');
    const date = parseDate(get('date'), layout.dateFormat);
    let amount;
    if (idx.amount >= 0) amount = parseAmount(get('amount'));
    else {
      const debit = parseAmount(get('debit'));
      const credit = parseAmount(get('credit'));
      amount = debit == null && credit == null ? null : (credit || 0) - Math.abs(debit || 0);
    }
    if (amount != null && layout.flip) amount = -amount;
    const description = get('description').trim().replace(/\s+/g, ' ');
    const rec = { row, date, amount, description, bankCategory: get('category').trim(), balance: parseAmount(get('balance')) };
    if (!date) rec.error = `Can't read the date "${get('date')}"`;
    else if (amount == null) rec.error = 'No amount on this row';
    out.push(rec);
  });
  return out;
}
