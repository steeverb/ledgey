// Made-up sample data, for looking around before importing real files.
// Every name, amount and balance here is invented. Sample accounts carry
// `sample: true` so Settings can remove them in one step.
// One Freedom card row is left out of its CSV on purpose, so a statement
// check shows how a gap is flagged.

import { addMonths, monthOf, monthRange, isoDate, cents, sum } from './util.js';

export function isSample(acct) {
  return !!acct.sample;
}

function rng(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ACCOUNTS = [
  { id: 's-chk', code: 'CHK', institution: 'Chase', name: 'Total Checking', kind: 'checking', mask: '0001', start: 6200 },
  { id: 's-sav', code: 'SAV', institution: 'Chase', name: 'Savings', kind: 'savings', mask: '0002', start: 21000 },
  { id: 's-sap', code: 'SAP', institution: 'Chase', name: 'Sapphire Preferred', kind: 'credit', mask: '0003', start: -840 },
  { id: 's-fre', code: 'FRE', institution: 'Chase', name: 'Freedom Unlimited', kind: 'credit', mask: '0004', start: -910 },
  { id: 's-amz', code: 'AMZ', institution: 'Chase', name: 'Amazon Prime Visa', kind: 'credit', mask: '0005', start: -420 },
  { id: 's-401', code: '401K', institution: 'Fidelity', name: '401(k)', kind: 'retirement', mask: '0006', start: 182000, contrib: 1500 },
  { id: 's-ira', code: 'IRA', institution: 'Vanguard', name: 'Rollover IRA', kind: 'retirement', mask: '0007', start: 64000, contrib: 0 },
  { id: 's-403', code: '403B', institution: 'T. Rowe Price', name: '403(b)', kind: 'retirement', mask: '0008', start: 23000, contrib: 300 },
  { id: 's-sch', code: 'SCH', institution: 'Schwab', name: 'Brokerage', kind: 'brokerage', mask: '0009', start: 41000, contrib: 0 },
  { id: 's-bet', code: 'BET', institution: 'Betterment', name: 'Investing', kind: 'brokerage', mask: '0010', start: 18000, contrib: 200 },
];

const CARD_SPEND = {
  's-sap': [
    ['dining', ['CAFE MOGADOR', 'JOE COFFEE', 'SHAKE SHACK', 'VIA CAROTA', 'XI AN FAMOUS FOODS', 'RUSS & DAUGHTERS'], 9, 18, 110, 'Food & Drink'],
    ['entertainment', ['AMC 34TH ST 14', 'NETFLIX.COM', 'SPOTIFY USA'], 3, 12, 45, 'Entertainment'],
  ],
  's-fre': [
    ['groceries', ["TRADER JOE'S #546", 'WHOLE FOODS MKT #10234', 'KEY FOOD 0412', 'FAIRWAY MARKET'], 9, 45, 150, 'Groceries'],
    ['transport', ['MTA*NYCT PAYGO', 'UBER *TRIP', 'CITIBIKE'], 7, 3, 38, 'Travel'],
    ['health', ['DUANE READE #14200', 'EQUINOX MEMBERSHIP'], 2, 18, 90, 'Health & Wellness'],
  ],
  's-amz': [
    ['shopping', ['AMAZON MKTPL*2K4', 'AMAZON.COM*1R7', 'UNIQLO 5TH AVE', 'TARGET 00027'], 6, 18, 120, 'Shopping'],
    ['kids-entertainment', ['LEGO STORE ROCKEFELLER', 'CHILDRENS MUSEUM OF ARTS'], 2, 25, 70, 'Entertainment'],
  ],
};

export function buildSample(today, categories = []) {
  const rand = rng(20261206);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (lo, hi) => cents(lo + rand() * (hi - lo));
  const thisMonth = monthOf(today);
  const first = addMonths(thisMonth, -5);
  const months = [0, 1, 2, 3, 4, 5].map((i) => addMonths(first, i));
  const accounts = ACCOUNTS.map(({ start, contrib, ...a }) => ({ ...a, owner: 'me', sample: true }));
  const truth = [];
  const add = (accountId, date, description, amount, categoryId, bankCategory = '', holder = 'me') => {
    if (date > today) return;
    truth.push({ accountId, date, description, amount: cents(amount), categoryId, bankCategory, holder });
  };

  // Track card balances owed so payments match the prior statement.
  const cardOwed = { 's-sap': -840, 's-fre': -910, 's-amz': -420 };

  months.forEach((m, mi) => {
    const [y, mo] = m.split('-').map(Number);
    const d = (day) => isoDate(y, mo, Math.min(day, Number(monthRange(m)[1].slice(8))));
    // Checking: pay, housing, bills, savings transfer, card payments.
    add('s-chk', d(1), 'PAYROLL DIRECT DEP ACME RESEARCH', 4925, 'income');
    add('s-chk', d(15), 'PAYROLL DIRECT DEP ACME RESEARCH', 4925, 'income');
    add('s-chk', d(1), 'CO-OP MAINTENANCE 22 PARK OWNERS', -2850, 'home');
    add('s-chk', d(6), 'CON ED OF NY INTELL CK', -between(95, 180), 'bills');
    add('s-chk', d(9), 'VERIZON WIRELESS PAYMENTS', -94.5, 'bills');
    add('s-chk', d(11), 'SPECTRUM CABLE', -79.99, 'bills');
    add('s-chk', d(3), 'BROOKLYN MUSIC SCHOOL TUITION', -380, 'kids-education');
    add('s-chk', d(16), 'ONLINE TRANSFER TO SAV ...0002', -500, 'transfers');
    add('s-sav', d(16), 'ONLINE TRANSFER FROM CHK ...0001', 500, 'transfers');
    add('s-sav', d(28), 'INTEREST PAYMENT', between(14, 22), 'income');
    if (mi % 2 === 0) add('s-chk', d(12), 'ATM WITHDRAWAL 0412 BROADWAY', -100, 'uncategorized');
    for (const [id, owed] of Object.entries(cardOwed)) {
      if (owed < 0) {
        add('s-chk', d(20), `CHASE CREDIT CRD AUTOPAY ...${ACCOUNTS.find((a) => a.id === id).mask}`, owed, 'transfers');
        add(id, d(20), 'Payment Thank You-Mobile', -owed, 'transfers');
      }
    }
    // Card spending.
    for (const [id, groups] of Object.entries(CARD_SPEND)) {
      for (const [cat, merchants, count, lo, hi, bankCat] of groups) {
        for (let i = 0; i < count; i++) {
          const holder = id === 's-amz' && rand() < 0.4 ? 'partner' : 'me';
          add(id, d(1 + Math.floor(rand() * 28)), pick(merchants), -between(lo, hi), cat, bankCat, holder);
        }
      }
    }
    if (mi === 2) add('s-sap', d(18), 'DELTA AIR LINES', -486.4, 'travel', 'Travel');
    // This month's statement balance becomes next month's payment.
    for (const id of Object.keys(cardOwed)) {
      const rows = truth.filter((t) => t.accountId === id && monthOf(t.date) === m && !t.description.startsWith('Payment'));
      cardOwed[id] = cents(sum(rows, (t) => t.amount));
    }
  });

  // Statement balances from the true rows, for every finished month.
  const balances = [];
  const batches = [];
  const nowIso = `${today}T09:00:00.000Z`;
  for (const a of ACCOUNTS.filter((x) => ['checking', 'savings', 'credit'].includes(x.kind))) {
    let running = a.start;
    months.forEach((m, mi) => {
      if (m === thisMonth) return;
      const [start, end] = monthRange(m);
      const opening = running;
      running = cents(running + sum(truth.filter((t) => t.accountId === a.id && monthOf(t.date) === m), (t) => t.amount));
      const batchId = `${a.code}-${m}-STMT`;
      batches.push({ id: batchId, accountId: a.id, kind: 'pdf', fileName: `${a.code.toLowerCase()}_statement_${m}.pdf`, periodStart: start, periodEnd: end, importedAt: nowIso, rowCount: 0 });
      balances.push({
        id: `s-bal-${a.id}-${m}`, accountId: a.id, periodStart: mi === 0 ? start : null, periodEnd: end,
        closing: running, opening: mi === 0 ? opening : null,
        source: { kind: 'pdf', batchId, file: `${a.code.toLowerCase()}_statement_${m}.pdf`, page: 1, label: a.kind === 'credit' ? 'New Balance' : 'Ending Balance' },
        ...(a.kind === 'credit' ? { due: { date: new Date(Date.parse(end) + 25 * 86400000).toISOString().slice(0, 10), minimum: cents(Math.max(35, Math.round(-running * 0.02))) } } : {}),
      });
    });
  }
  for (const a of ACCOUNTS.filter((x) => !['checking', 'savings', 'credit'].includes(x.kind))) {
    let value = a.start;
    months.forEach((m) => {
      if (m === thisMonth) return;
      value = cents(value * (1 + (rand() - 0.4) * 0.04) + a.contrib);
      const end = monthRange(m)[1];
      const batchId = `${a.code}-${m}-STMT`;
      batches.push({ id: batchId, accountId: a.id, kind: 'pdf', fileName: `${a.code.toLowerCase()}_statement_${m}.pdf`, periodStart: null, periodEnd: end, importedAt: nowIso, rowCount: 0 });
      balances.push({ id: `s-bal-${a.id}-${m}`, accountId: a.id, periodStart: null, periodEnd: end, closing: value, opening: null, source: { kind: 'pdf', batchId, file: `${a.code.toLowerCase()}_statement_${m}.pdf`, page: 1, label: 'Ending Balance' } });
    });
  }

  // The planted gap: one Freedom purchase in the fourth month is missing from its CSV.
  const gapMonth = months[3];
  const gap = truth.find((t) => t.accountId === 's-fre' && monthOf(t.date) === gapMonth && t.amount < 0);
  const imported = truth.filter((t) => t !== gap);

  // CSV batches: one per account per month, rows numbered newest first like Chase.
  const transactions = [];
  for (const a of ACCOUNTS.filter((x) => ['checking', 'savings', 'credit'].includes(x.kind))) {
    for (const m of months) {
      const rows = imported.filter((t) => t.accountId === a.id && monthOf(t.date) === m).sort((p, q) => q.date.localeCompare(p.date));
      if (!rows.length) continue;
      const batchId = `${a.code}-${m}`;
      batches.push({ id: batchId, accountId: a.id, kind: 'csv', fileName: `Chase${a.mask}_Activity_${m.replace('-', '')}.csv`, periodStart: rows[rows.length - 1].date, periodEnd: rows[0].date, importedAt: nowIso, rowCount: rows.length, rowsInFile: rows.length });
      rows.forEach((t, i) => transactions.push({
        id: `s-t-${a.id}-${m}-${i}`, ...t, batchId, row: i + 2,
        key: `${t.accountId}|${t.date}|${t.amount.toFixed(2)}|${t.description.toLowerCase()}|${i}`,
      }));
    }
  }

  const budgets = { groceries: 1000, dining: 700, shopping: 450, transport: 250, bills: 400, home: 2900, entertainment: 150, 'kids-education': 400, 'kids-entertainment': 120, health: 150, travel: 300 };
  const cats = categories.filter((c) => budgets[c.id] && !c.budget).map((c) => ({ ...c, budget: budgets[c.id] }));

  return { accounts, batches, transactions, balances, categories: cats };
}

// Writes Chase-style CSV text for one sample account and month, for testing the importer.
export function sampleCSV(bundle, accountId, month) {
  const acct = bundle.accounts.find((a) => a.id === accountId);
  const rows = bundle.transactions.filter((t) => t.accountId === accountId && monthOf(t.date) === month).sort((a, b) => a.row - b.row);
  const us = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
  const q = (s) => (/[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  if (acct.kind === 'credit') {
    return ['Transaction Date,Post Date,Description,Category,Type,Amount,Memo',
      ...rows.map((t) => [us(t.date), us(t.date), q(t.description), q(t.bankCategory || ''), t.amount > 0 ? 'Payment' : 'Sale', t.amount.toFixed(2), ''].join(','))].join('\n') + '\n';
  }
  let bal = 0;
  const lines = rows.map((t) => ({ t })).reverse().map((x) => { bal = cents(bal + x.t.amount); return { ...x, bal }; }).reverse();
  return ['Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #',
    ...lines.map(({ t, bal: b }) => [t.amount > 0 ? 'CREDIT' : 'DEBIT', us(t.date), q(t.description), t.amount.toFixed(2), t.amount > 0 ? 'ACH_CREDIT' : 'ACH_DEBIT', b.toFixed(2), ''].join(',') + ',')].join('\n') + '\n';
}

