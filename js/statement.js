// Finds balances and dates in the text of a PDF statement.
// pdfreader.js pulls the text lines out of the PDF; this file only reads them,
// so it runs in Node tests too. Nothing leaves the device.

import { parseAmount, parseDate } from './csv.js';
import { isoDate, monthIndex } from './util.js';

const AMOUNT_RE = /(?:-\s*)?\(?\$\s?[\d,]+\.\d{2}\)?-?|(?:-\s*)?\(?\b\d{1,3}(?:,\d{3})+\.\d{2}\)?-?|(?:-\s*)?\(?\b\d+\.\d{2}\)?-?/g;

export function normalizeLabel(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\d$,.()]+/g, ' ')
    .replace(/[^a-z& ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// lines: [{ page, text }]
// Returns every amount with the words printed before it on the same line.
export function findAmounts(lines) {
  const out = [];
  lines.forEach((line, lineIndex) => {
    const text = line.text;
    AMOUNT_RE.lastIndex = 0;
    let m;
    let last = 0;
    while ((m = AMOUNT_RE.exec(text))) {
      const amount = parseAmount(m[0].replace(/\s/g, ''));
      if (amount == null) continue;
      const before = text.slice(last, m.index);
      const label = before.replace(/[:\s]+$/, '').trim();
      out.push({ page: line.page, lineIndex, label, key: normalizeLabel(label), amount, text, raw: m[0] });
      last = m.index + m[0].length;
    }
  });
  return out.filter((c) => c.key.length > 0);
}

// Finds the amount whose label matches a label learned earlier.
export function matchLabel(candidates, learnedKey) {
  if (!learnedKey) return null;
  return candidates.find((c) => c.key === learnedKey)
    || candidates.find((c) => c.key.endsWith(learnedKey) || learnedKey.endsWith(c.key))
    || null;
}

const MONTH_WORD = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const NUM_DATE = '(\\d{1,2}/\\d{1,2}/\\d{2,4})';
const WORD_DATE = `(${MONTH_WORD}\\.? \\d{1,2},? \\d{4})`;

function readAnyDate(s) {
  const t = s.trim();
  const n = parseDate(t, 'MM/DD/YYYY');
  if (n) return n;
  const m = t.match(new RegExp(`^${MONTH_WORD}\\.? (\\d{1,2}),? (\\d{4})$`, 'i'));
  if (m) return isoDate(Number(m[3]), monthIndex(m[1]) + 1, Number(m[2]));
  return null;
}

// Looks for the statement period, such as "09/14/26 - 10/13/26" or
// "September 1, 2026 through September 30, 2026". Falls back to the
// latest date on the first page.
export function findPeriod(lines) {
  const anyDate = `(?:${NUM_DATE}|${WORD_DATE})`;
  const range = new RegExp(`${anyDate}\\s*(?:-|–|to|through|thru)\\s*${anyDate}`, 'i');
  for (const line of lines) {
    const m = line.text.match(range);
    if (m) {
      const parts = m[0].split(/\s*(?:-|–|\bto\b|\bthrough\b|\bthru\b)\s*/i).filter(Boolean);
      const start = readAnyDate(parts[0]);
      const end = readAnyDate(parts[parts.length - 1]);
      if (start && end && start <= end) return { start, end, text: line.text, page: line.page };
    }
  }
  const dates = [];
  const single = new RegExp(anyDate, 'gi');
  for (const line of lines.filter((l) => l.page === 1 && !/\bdue\b/i.test(l.text))) {
    for (const m of line.text.matchAll(single)) {
      const d = readAnyDate(m[0]);
      if (d) dates.push(d);
    }
  }
  dates.sort();
  return dates.length ? { start: null, end: dates[dates.length - 1], text: null, page: 1 } : null;
}

// Finds a card statement's payment due date, such as "Payment Due Date: 01/08/27"
// or "Payment Due Date" with the date on the next line.
export function findDueDate(lines) {
  const anyDate = new RegExp(`(?:${NUM_DATE}|${WORD_DATE})`, 'i');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/payment\s+due\s+date|due\s+date/i.test(line.text)) continue;
    const after = line.text.split(/due\s+date/i).pop();
    let m = after.match(anyDate);
    if (!m && lines[i + 1]?.page === line.page) m = lines[i + 1].text.match(anyDate);
    const d = m && readAnyDate(m[0]);
    if (d) return { date: d, text: line.text, page: line.page };
  }
  return null;
}

// Picks the "Minimum Payment Due" amount, by the learned label first.
export function findMinimum(candidates, learnedKey) {
  return matchLabel(candidates, learnedKey) || candidates.find((c) => /minimum payment/.test(c.key)) || null;
}

// Credit card statements print what you owe as a positive number.
// Ledgey stores card balances as negative, so flip them.
export function toStoredBalance(kind, printed) {
  return kind === 'credit' ? -printed : printed;
}
