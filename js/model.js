// The data model and every calculation the screens show.
// Everything here works on a plain `data` object, so it runs in Node tests too:
// { accounts, batches, transactions, balances, categories, rules, profiles, settings }
//
// Sign convention: every amount is from the account's point of view.
// Money into the account is positive, money out is negative.
// Credit card balances are stored as negative numbers (money owed),
// so for every account: closing = opening + sum(rows in the period).

import { sum, cents, uid, todayISO, dateLabel, monthOf, addMonths, monthRange, monthLabel, monthName, plural, money } from './util.js';

export const ACCOUNT_KINDS = {
  checking: { label: 'Checking', group: 'cash', hasRows: true },
  savings: { label: 'Savings', group: 'cash', hasRows: true },
  credit: { label: 'Credit card', group: 'credit', hasRows: true },
  retirement: { label: 'Retirement', group: 'retirement', hasRows: false },
  brokerage: { label: 'Brokerage', group: 'investment', hasRows: false },
};

export const GROUPS = [
  { id: 'cash', title: 'Cash' },
  { id: 'credit', title: 'Credit cards' },
  { id: 'retirement', title: 'Retirement' },
  { id: 'investment', title: 'Investments' },
];

// Who an account or row belongs to. 'shared' is for a joint account or a card you both use.
export const HOLDERS = { me: 'Me', partner: 'Partner', shared: 'Shared' };

// Colors follow the prototype's palette.
export function defaultCategories() {
  const list = [
    ['income', 'Income', 'income', '#087f4a'],
    ['transfers', 'Transfers', 'transfer', '#aab3ad'],
    ['groceries', 'Groceries', 'expense', '#12c46c'],
    ['dining', 'Food & Dining', 'expense', '#ff9f1c'],
    ['shopping', 'Shopping', 'expense', '#7c4dff'],
    ['transport', 'Auto & Transport', 'expense', '#1a73e8'],
    ['bills', 'Bills & Utilities', 'expense', '#0b5cad'],
    ['home', 'Home', 'expense', '#8a5a00'],
    ['health', 'Health & Fitness', 'expense', '#e8344e'],
    ['entertainment', 'Entertainment', 'expense', '#29b6f6'],
    ['travel', 'Travel', 'expense', '#ffb74d'],
    ['kids-education', 'Kids Education', 'expense', '#065f37'],
    ['kids-entertainment', 'Kids Entertainment', 'expense', '#ffcd2e'],
    ['personal', 'Personal Care', 'expense', '#b3162f'],
    ['gifts', 'Gifts & Donations', 'expense', '#5b645e'],
    ['fees', 'Fees & Charges', 'expense', '#4a524d'],
    ['uncategorized', 'Uncategorized', 'expense', '#c3cbc6'],
  ];
  return list.map(([id, name, kind, color]) => ({ id, name, kind, color, budget: 0 }));
}

export function defaultRules() {
  return [
    { id: 'r-payment', match: 'payment thank you', categoryId: 'transfers' },
    { id: 'r-autopay', match: 'automatic payment', categoryId: 'transfers' },
    { id: 'r-epay', match: 'epay', categoryId: 'transfers' },
    { id: 'r-transfer', match: 'online transfer', categoryId: 'transfers' },
    { id: 'r-payroll', match: 'payroll', categoryId: 'income' },
    { id: 'r-dirdep', match: 'direct dep', categoryId: 'income' },
  ];
}

// Chase's own Category column, mapped to Ledgey categories as a first guess.
export const CHASE_CATEGORY_MAP = {
  'groceries': 'groceries',
  'food & drink': 'dining',
  'shopping': 'shopping',
  'travel': 'travel',
  'gas': 'transport',
  'automotive': 'transport',
  'entertainment': 'entertainment',
  'bills & utilities': 'bills',
  'health & wellness': 'health',
  'personal': 'personal',
  'home': 'home',
  'education': 'kids-education',
  'gifts & donations': 'gifts',
  'fees & adjustments': 'fees',
  'professional services': 'bills',
};

export function emptyData() {
  return {
    accounts: [],
    batches: [],
    transactions: [],
    balances: [],
    categories: defaultCategories(),
    rules: defaultRules(),
    profiles: [],
    settings: {},
  };
}

// ---------- lookups ----------

export function byId(list, id) {
  return list.find((x) => x.id === id);
}

export function categoryOf(data, tx) {
  return byId(data.categories, tx.categoryId) || byId(data.categories, 'uncategorized') || { id: 'uncategorized', name: 'Uncategorized', kind: 'expense', color: '#c3cbc6' };
}

export function kindOf(data, tx) {
  return categoryOf(data, tx).kind;
}

export function accountLabel(acct) {
  if (!acct) return 'Unknown account';
  return acct.institution ? `${acct.institution} ${acct.name}` : acct.name;
}

export function accountHasRows(acct) {
  return ACCOUNT_KINDS[acct?.kind]?.hasRows ?? true;
}

export function sourceLabel(data, tx) {
  if (!tx.batchId) return 'Manual entry';
  const batch = byId(data.batches, tx.batchId);
  if (!batch) return 'Missing source';
  return tx.row ? `${batch.id} · row ${tx.row}` : `${batch.id} · added by hand`;
}

// ---------- categorizing ----------

export function normalizeMerchant(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function categorize(data, description, bankCategory) {
  const d = normalizeMerchant(description);
  for (const rule of data.rules) {
    if (rule.match && d.includes(rule.match.toLowerCase())) {
      if (byId(data.categories, rule.categoryId)) return rule.categoryId;
    }
  }
  const mapped = CHASE_CATEGORY_MAP[normalizeMerchant(bankCategory)];
  if (mapped && byId(data.categories, mapped)) return mapped;
  return 'uncategorized';
}

// A merchant "key" for making rules: drops store numbers and trailing noise.
export function merchantKey(description) {
  return normalizeMerchant(description)
    .replace(/#\s*\d+.*$/, '')
    .replace(/\s\d{3,}.*$/, '')
    .replace(/[*].*$/, '')
    .trim();
}

// ---------- filtering ----------

export function txInMonth(data, month, { holder } = {}) {
  return data.transactions.filter((t) => monthOf(t.date) === month && (!holder || t.holder === holder));
}

export function txBetween(data, from, to, filter = {}) {
  return data.transactions.filter((t) => t.date >= from && t.date <= to &&
    (!filter.accountId || t.accountId === filter.accountId) &&
    (!filter.categoryId || t.categoryId === filter.categoryId) &&
    (!filter.holder || t.holder === filter.holder));
}

export function monthsWithData(data) {
  const set = new Set();
  for (const t of data.transactions) set.add(monthOf(t.date));
  for (const b of data.balances) set.add(monthOf(b.periodEnd));
  return [...set].sort();
}

// ---------- money in and out ----------

// Spending counts expense categories only (refunds reduce it).
// Income counts income categories only. Transfers count as neither.
export function totals(data, txs) {
  const byCategory = new Map();
  let income = 0;
  let spend = 0;
  for (const t of txs) {
    const cat = categoryOf(data, t);
    if (cat.kind === 'transfer') continue;
    const amt = Math.round(t.amount * 100);
    if (cat.kind === 'income') {
      income += amt;
    } else {
      spend -= amt;
      byCategory.set(cat.id, (byCategory.get(cat.id) || 0) - amt);
    }
  }
  const cats = [...byCategory.entries()]
    .map(([id, c]) => ({ category: byId(data.categories, id) || categoryOf(data, { categoryId: id }), amount: c / 100 }))
    .filter((x) => Math.abs(x.amount) >= 0.005)
    .sort((a, b) => b.amount - a.amount);
  return { income: income / 100, spend: spend / 100, net: (income - spend) / 100, byCategory: cats, count: txs.length };
}

export function monthTotals(data, month, opts = {}) {
  return totals(data, txInMonth(data, month, opts));
}

export function trend(data, endMonth, n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = addMonths(endMonth, -i);
    out.push({ month: m, ...monthTotals(data, m) });
  }
  return out;
}

// Fraction of the month that has passed, for the TODAY marker. null for past months.
export function monthProgress(month, today) {
  const tm = monthOf(today);
  if (month < tm) return null;
  if (month > tm) return 0;
  const [, end] = monthRange(month);
  return Number(today.slice(8, 10)) / Number(end.slice(8, 10));
}

export function budgetStatus(data, month) {
  const t = monthTotals(data, month);
  const spentBy = new Map(t.byCategory.map((x) => [x.category.id, x.amount]));
  const rows = data.categories
    .filter((c) => c.kind === 'expense' && c.budget > 0)
    .map((c) => {
      const spent = cents(spentBy.get(c.id) || 0);
      const pct = c.budget ? spent / c.budget : 0;
      return { category: c, spent, budget: c.budget, left: cents(c.budget - spent), pct, state: pct > 1 ? 'over' : pct >= 0.85 ? 'warn' : 'ok' };
    })
    .sort((a, b) => b.pct - a.pct);
  const budgetTotal = sum(rows, (r) => r.budget);
  const spentInBudgets = sum(rows, (r) => r.spent);
  return { rows, budgetTotal, spentInBudgets, spendTotal: t.spend, pct: budgetTotal ? spentInBudgets / budgetTotal : 0 };
}

// ---------- balances and statement checks ----------

export function balancesFor(data, accountId) {
  return data.balances.filter((b) => b.accountId === accountId).sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
}

// The balance to show for an account in a month: that month's statement,
// or the latest earlier one (flagged as carried forward).
export function balanceAt(data, accountId, month) {
  const list = balancesFor(data, accountId).filter((b) => monthOf(b.periodEnd) <= month);
  const snap = list[list.length - 1];
  if (!snap) return null;
  return { snapshot: snap, amount: snap.closing, carried: monthOf(snap.periodEnd) !== month };
}

// Turns the Update balances form into balance records. `entries` maps an
// account id to the amount as printed (a card's amount owed is positive), or
// to { amount, dueDate, minimum } for a card.
// A typed balance already on that date is replaced. A balance read from a
// file on that date is kept (listed in `kept`), though a due date and
// minimum can be added to it. A due date with no balance on that date is
// listed in `needAmount`.
export function typedBalanceUpdates(data, periodEnd, entries) {
  const save = [];
  const kept = [];
  const needAmount = [];
  const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  for (const [accountId, raw] of Object.entries(entries)) {
    const acct = byId(data.accounts, accountId);
    if (!acct) continue;
    const e = raw && typeof raw === 'object' ? raw : { amount: raw };
    const amount = num(e.amount);
    const min = num(e.minimum);
    const due = acct.kind === 'credit' && e.dueDate ? { date: e.dueDate, minimum: min == null ? null : cents(min) } : null;
    if (amount == null && !due) continue;
    const same = data.balances.find((b) => b.accountId === accountId && b.periodEnd === periodEnd);
    const fromFile = same && same.source?.kind && same.source.kind !== 'manual';
    if (fromFile) {
      if (due) save.push({ ...same, due });
      if (amount != null) kept.push(accountId);
      continue;
    }
    if (amount == null && !same) { needAmount.push(accountId); continue; }
    const closing = amount == null ? same.closing : cents(acct.kind === 'credit' ? -amount : amount);
    const rec = same
      ? { ...same, closing }
      : { id: uid('b'), accountId, periodEnd, periodStart: null, closing, opening: null, source: { kind: 'manual' } };
    if (due) rec.due = due;
    save.push(rec);
  }
  return { save, kept, needAmount };
}

// Each card's latest statement that has a due date, with what has been paid
// toward it since (positive rows dated after the statement closed).
export function cardPayments(data, today) {
  const out = [];
  for (const acct of data.accounts) {
    if (acct.kind !== 'credit') continue;
    const withDue = balancesFor(data, acct.id).filter((b) => b.due?.date);
    const snap = withDue[withDue.length - 1];
    if (!snap) continue;
    const owed = cents(-snap.closing);
    const minimum = snap.due.minimum ?? null;
    const paid = sum(data.transactions.filter((t) => t.accountId === acct.id && t.amount > 0 && t.date > snap.periodEnd), (t) => t.amount);
    const days = Math.round((Date.parse(snap.due.date) - Date.parse(today)) / 86400000);
    let state = 'due';
    if (owed <= 0 || paid >= owed) state = 'paid';
    else if (minimum != null && paid >= minimum) state = 'minimum';
    else if (days < 0) state = 'overdue';
    out.push({ account: acct, snapshot: snap, dueDate: snap.due.date, minimum, owed, paid, days, state });
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

// Checks each statement balance against the rows. Returns newest first.
export function statementChecks(data, accountId) {
  const acct = byId(data.accounts, accountId);
  const snaps = balancesFor(data, accountId);
  const rows = data.transactions.filter((t) => t.accountId === accountId);
  const out = [];
  snaps.forEach((snap, i) => {
    const prev = snaps[i - 1];
    const check = { snapshot: snap, month: monthOf(snap.periodEnd) };
    if (!accountHasRows(acct)) {
      check.status = 'snapshot';
      check.change = prev ? cents(snap.closing - prev.closing) : null;
      out.push(check);
      return;
    }
    const opening = snap.opening ?? prev?.closing;
    let from = snap.periodStart || null;
    let inPeriod;
    if (from) inPeriod = rows.filter((t) => t.date >= from && t.date <= snap.periodEnd);
    else if (prev) inPeriod = rows.filter((t) => t.date > prev.periodEnd && t.date <= snap.periodEnd);
    else inPeriod = null;
    check.opening = opening ?? null;
    if (opening == null || inPeriod == null) {
      check.status = 'no-opening';
      out.push(check);
      return;
    }
    check.moneyIn = sum(inPeriod.filter((t) => t.amount > 0), (t) => t.amount);
    check.moneyOut = sum(inPeriod.filter((t) => t.amount < 0), (t) => t.amount);
    check.rowCount = inPeriod.length;
    check.computed = cents(opening + check.moneyIn + check.moneyOut);
    check.diff = cents(snap.closing - check.computed);
    check.status = Math.abs(check.diff) < 0.005 ? 'ties' : 'off';
    check.from = from || nextDay(prev.periodEnd);
    out.push(check);
  });
  return out.reverse();
}

function nextDay(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// One status per account, for the Accounts page and the trace line.
export function accountStatus(data, accountId, month) {
  const acct = byId(data.accounts, accountId);
  const checks = statementChecks(data, accountId);
  const thisMonth = checks.find((c) => c.month === month);
  const latest = checks[0];
  const rowCount = data.transactions.filter((t) => t.accountId === accountId).length;
  if (!accountHasRows(acct)) {
    if (!latest) return { code: 'none', text: 'No balance yet', rowCount };
    return { code: 'snapshot', text: 'Snapshot, no rows', rowCount };
  }
  const c = thisMonth || latest;
  if (!c) return { code: 'none', text: rowCount ? 'No statement balance yet' : 'No data yet', rowCount };
  if (c.status === 'ties') return { code: 'ties', text: 'Ties to statement', check: c, rowCount };
  if (c.status === 'off') return { code: 'off', text: `Off by ${money(Math.abs(c.diff))}`, check: c, rowCount };
  return { code: 'no-opening', text: 'Needs an opening balance', check: c, rowCount };
}

// ---------- net worth ----------

export function netWorth(data, month) {
  const groups = GROUPS.map((g) => ({ ...g, accounts: [], total: 0 }));
  for (const acct of data.accounts) {
    const kind = ACCOUNT_KINDS[acct.kind] || ACCOUNT_KINDS.checking;
    const g = groups.find((x) => x.id === kind.group);
    const bal = balanceAt(data, acct.id, month);
    const prev = balanceAt(data, acct.id, addMonths(month, -1));
    g.accounts.push({ account: acct, balance: bal, change: bal && prev ? cents(bal.amount - prev.amount) : null });
  }
  for (const g of groups) g.total = sum(g.accounts, (a) => a.balance?.amount || 0);
  const get = (id) => groups.find((g) => g.id === id).total;
  const assets = cents(get('cash') + get('retirement') + get('investment'));
  const debt = cents(-get('credit'));
  return { groups, assets, debt, cash: get('cash'), invest: cents(get('retirement') + get('investment')), total: cents(assets - debt) };
}

export function netWorthTrend(data, endMonth, n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = addMonths(endMonth, -i);
    out.push({ month: m, total: netWorth(data, m).total });
  }
  return out;
}

// ---------- alerts and trace line ----------

export function alerts(data, month, today = todayISO()) {
  const out = [];
  for (const p of cardPayments(data, today)) {
    if (p.state === 'overdue' && p.days >= -30) {
      out.push({ kind: 'overdue', tag: 'Overdue', text: `${accountLabel(p.account)} was due ${dateLabel(p.dueDate)}${p.minimum != null ? `, minimum ${money(p.minimum)}` : ''}. No payment in Ledgey since the statement.`, href: `#/account/${p.account.id}` });
    } else if (p.state === 'due' && p.days <= 7) {
      out.push({ kind: 'due', tag: 'Payment due', text: `${accountLabel(p.account)} is due ${p.days === 0 ? 'today' : p.days === 1 ? 'tomorrow' : dateLabel(p.dueDate)}${p.minimum != null ? `, minimum ${money(p.minimum)}` : ''}.`, href: `#/account/${p.account.id}` });
    }
  }
  for (const acct of data.accounts) {
    for (const c of statementChecks(data, acct.id)) {
      if (c.status === 'off' && c.month <= month && c.month >= addMonths(month, -5)) {
        out.push({ kind: 'unreconciled', tag: 'Unreconciled', text: `${accountLabel(acct)} for ${monthName(c.month)} is off by ${money(Math.abs(c.diff))} against its statement.`, href: `#/account/${acct.id}?month=${c.month}` });
      }
    }
  }
  for (const b of budgetStatus(data, month).rows) {
    if (b.state === 'over') {
      out.push({ kind: 'budget', tag: 'Over budget', text: `${b.category.name} is ${money(b.spent - b.budget)} over its ${money(b.budget, { whole: true })} budget.`, href: `#/transactions?cat=${b.category.id}&month=${month}` });
    }
  }
  const unc = txInMonth(data, month).filter((t) => t.categoryId === 'uncategorized' || !byId(data.categories, t.categoryId));
  if (unc.length) {
    out.push({ kind: 'uncategorized', tag: 'To sort', text: `${plural(unc.length, 'row')} in ${monthName(month)} have no category.`, href: `#/transactions?cat=uncategorized&month=${month}` });
  }
  return out;
}

export function traceLine(data, month) {
  const txs = txInMonth(data, month);
  const batchIds = new Set(txs.filter((t) => t.batchId).map((t) => t.batchId));
  const manual = txs.filter((t) => !t.batchId || !t.row).length;
  const rowAccounts = data.accounts.filter((a) => accountHasRows(a));
  let tie = 0;
  let checked = 0;
  for (const a of rowAccounts) {
    const c = statementChecks(data, a.id).find((x) => x.month === month);
    if (c && (c.status === 'ties' || c.status === 'off')) {
      checked++;
      if (c.status === 'ties') tie++;
    }
  }
  if (!txs.length) return `No rows for ${monthName(month)} yet.`;
  let line = `${plural(txs.length, 'row')} from ${plural(batchIds.size, 'file')} in ${monthName(month)}`;
  if (manual) line += `, ${manual} added by hand`;
  line += '.';
  if (rowAccounts.length) {
    line += checked
      ? ` ${tie} of ${plural(rowAccounts.length, 'account')} tie to their statements.`
      : ' No statement balances for this month yet.';
  }
  return line;
}

export { monthLabel };
