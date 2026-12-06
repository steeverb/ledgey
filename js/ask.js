// Plain-language questions.
//
// A question becomes a small "intent" (what to measure, for which category or
// account, over which months). Ledgey then works out the answer from your own
// rows, so every figure links back to its source.
//
// Turning words into an intent happens in one of two ways:
//  1. Built-in reading of common phrasings (always available, no model).
//  2. Ollama on your Mac, if you switch it on in Settings. The model sees only
//     your question plus category names, account names and month names.
//     It never sees amounts, merchants or rows.

import { addMonths, monthOf, monthLabel, monthName, monthIndex, monthRange, money, plural, sum, cents, pad } from './util.js';
import {
  totals, txBetween, budgetStatus, netWorth, balanceAt, accountLabel, byId,
  merchantKey, normalizeMerchant, categoryOf, sourceLabel,
} from './model.js';

export const INTENT_TYPES = ['cashflow', 'spending', 'income', 'budget', 'networth', 'top', 'balance', 'help'];

export const EXAMPLES = [
  "What's my cash flow looking like?",
  'How much did we spend on dining last month?',
  'Am I over budget this month?',
  'What were my biggest expenses in the last 3 months?',
  "What's our net worth?",
  'How much did I spend at Amazon this year?',
];

const SYNONYMS = {
  dining: ['dining', 'restaurant', 'restaurants', 'eating out', 'takeout', 'food'],
  groceries: ['grocery', 'groceries', 'supermarket'],
  transport: ['gas', 'uber', 'lyft', 'taxi', 'car', 'transport', 'transit', 'subway'],
  'kids-education': ['kids education', 'school', 'tuition'],
  'kids-entertainment': ['kids entertainment'],
  bills: ['bills', 'utilities', 'electric', 'phone bill', 'internet'],
  entertainment: ['entertainment', 'movies', 'streaming'],
  travel: ['travel', 'flights', 'hotel', 'hotels', 'trip'],
  shopping: ['shopping', 'clothes', 'clothing'],
  health: ['health', 'doctor', 'pharmacy', 'gym', 'fitness'],
};

// ---------- built-in reading ----------

export function readPeriod(q, current) {
  const s = q.toLowerCase();
  const year = Number(current.slice(0, 4));
  let m;
  if (/\bthis month\b/.test(s)) return { from: current, to: current };
  if (/\blast month\b/.test(s)) { const p = addMonths(current, -1); return { from: p, to: p }; }
  if ((m = s.match(/\b(?:last|past|previous)\s+(\d{1,2}|two|three|four|five|six|twelve)\s+months?\b/))) {
    const words = { two: 2, three: 3, four: 4, five: 5, six: 6, twelve: 12 };
    const n = Number(m[1]) || words[m[1]];
    return { from: addMonths(current, -(n - 1)), to: current };
  }
  if (/\b(this year|year to date|ytd|so far this year)\b/.test(s)) return { from: `${year}-01`, to: current };
  if (/\blast year\b/.test(s)) return { from: `${year - 1}-01`, to: `${year - 1}-12` };
  const monthRe = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b(?:\s+(\d{4}))?/g;
  const found = [...s.matchAll(monthRe)].map((x) => {
    const idx = monthIndex(x[1]);
    let key = x[2] ? `${x[2]}-${pad(idx + 1)}` : `${year}-${pad(idx + 1)}`;
    if (!x[2] && key > current) key = addMonths(key, -12);
    return key;
  });
  if (found.length) {
    if (/\bsince\b/.test(s)) return { from: found[0], to: current };
    const sorted = [...found].sort();
    return { from: sorted[0], to: sorted[sorted.length - 1] };
  }
  return null;
}

function findCategory(s, data) {
  for (const cat of data.categories) {
    if (s.includes(cat.name.toLowerCase())) return cat.id;
  }
  for (const [id, words] of Object.entries(SYNONYMS)) {
    if (byId(data.categories, id) && words.some((w) => new RegExp(`\\b${w}\\b`).test(s))) return id;
  }
  return null;
}

function findAccount(s, data) {
  let best = null;
  for (const a of data.accounts) {
    const name = a.name.toLowerCase();
    if (name.length >= 3 && s.includes(name)) {
      if (!best || name.length > best.name.length) best = a;
    }
  }
  return best?.id || null;
}

function findMerchant(s, data) {
  const after = s.match(/\b(?:at|on|from)\s+([a-z0-9&' .-]{3,30})/);
  if (!after) return null;
  const words = after[1].replace(/\b(this|last|in|since|during|over|the past).*$/, '').trim();
  if (words.length < 3) return null;
  const hit = data.transactions.find((t) => normalizeMerchant(t.description).includes(words));
  return hit ? words : null;
}

export function readQuestion(q, data, current) {
  const s = ` ${q.toLowerCase()} `;
  const intent = { type: null, category: null, merchant: null, accountId: null };
  if (/\bcash ?flow|money in and out|in and out|\bnet\b(?! worth)|\bsaving\b|\bsaved\b/.test(s)) intent.type = 'cashflow';
  else if (/net worth|\bworth\b/.test(s)) intent.type = 'networth';
  else if (/budget|left to spend/.test(s)) intent.type = 'budget';
  else if (/biggest|largest|\btop\b|most expensive/.test(s)) intent.type = 'top';
  else if (/\b(income|earn|earned|paycheck|paid in)\b/.test(s)) intent.type = 'income';
  else if (/\bbalance\b|how much (?:is|do (?:i|we) have) in/.test(s)) intent.type = 'balance';
  else if (/\bspen[dt]|\bcost|\bexpenses?\b|\bpaid\b|\bon\b/.test(s)) intent.type = 'spending';

  intent.category = findCategory(s, data);
  intent.accountId = findAccount(s, data);
  if (!intent.category) intent.merchant = findMerchant(s, data);
  if (!intent.type && (intent.category || intent.merchant)) intent.type = 'spending';
  if (!intent.type && intent.accountId) intent.type = 'balance';
  if (!intent.type) intent.type = 'help';

  const period = readPeriod(q, current);
  const def = intent.type === 'cashflow' ? { from: addMonths(current, -2), to: current } : { from: current, to: current };
  Object.assign(intent, period || def);
  return intent;
}

// ---------- Ollama ----------

export function modelPrompt(data, current) {
  const cats = data.categories.map((c) => `${c.id} = ${c.name}`).join('\n');
  const accts = data.accounts.map((a) => `${a.id} = ${accountLabel(a)}`).join('\n') || '(none yet)';
  return `You turn a question about personal finances into JSON for an app. Reply with JSON only.
Schema: {"type": one of ${INTENT_TYPES.join(', ')}, "category": category id or null, "merchant": lowercase shop name or null, "accountId": account id or null, "from": "YYYY-MM", "to": "YYYY-MM"}
Types: cashflow = money in vs out over months; spending = money spent (optionally on a category or at a merchant); income = money earned; budget = budget status for the "to" month; networth = net worth in the "to" month; top = biggest expenses; balance = an account's balance; help = anything else.
The current month is ${current}. "This month" means ${current}. Default to the current month, except cashflow, which defaults to the last 3 months.
Categories:
${cats}
Accounts:
${accts}`;
}

export function cleanIntent(raw, data, current) {
  const ok = (m) => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m);
  const intent = {
    type: INTENT_TYPES.includes(raw?.type) ? raw.type : 'help',
    category: byId(data.categories, raw?.category) ? raw.category : null,
    merchant: typeof raw?.merchant === 'string' && raw.merchant.trim().length >= 2 ? raw.merchant.trim().toLowerCase().slice(0, 40) : null,
    accountId: byId(data.accounts, raw?.accountId) ? raw.accountId : null,
    from: ok(raw?.from) ? raw.from : current,
    to: ok(raw?.to) ? raw.to : current,
  };
  if (intent.from > intent.to) [intent.from, intent.to] = [intent.to, intent.from];
  if (intent.to > current) intent.to = current;
  if (intent.from > intent.to) intent.from = intent.to;
  return intent;
}

export async function askModel(question, data, current, { url, model }) {
  const res = await fetch(`${url.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: modelPrompt(data, current) },
        { role: 'user', content: question },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
  const body = await res.json();
  return cleanIntent(JSON.parse(body.message?.content || '{}'), data, current);
}

export async function ollamaStatus({ url }) {
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/api/tags`);
    if (!res.ok) return { ok: false, error: `Ollama answered ${res.status}` };
    const body = await res.json();
    return { ok: true, models: (body.models || []).map((m) => m.name) };
  } catch (e) {
    return { ok: false, error: 'Ledgey could not reach Ollama.' };
  }
}

// ---------- answers ----------

function rangeLabel(from, to) {
  if (from === to) return monthLabel(from);
  if (from.slice(0, 4) === to.slice(0, 4)) return `${monthName(from).slice(0, 3)} to ${monthName(to).slice(0, 3)} ${to.slice(0, 4)}`;
  return `${monthLabel(from, { short: true })} to ${monthLabel(to, { short: true })}`;
}

function monthsIn(from, to) {
  const out = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

function txLink(params) {
  const q = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `#/transactions${q ? '?' + q : ''}`;
}

function matches(intent) {
  return (t) => !intent.merchant || normalizeMerchant(t.description).includes(intent.merchant);
}

// Returns { title, lead, figure, rows: [{ label, value, href }], link, linkText }
export function answer(intent, data) {
  const { from, to } = intent;
  const [start] = monthRange(from);
  const [, end] = monthRange(to);
  const span = rangeLabel(from, to);
  const base = { from, to };

  if (intent.type === 'cashflow') {
    const months = monthsIn(from, to).map((m) => ({ m, ...totals(data, txBetween(data, ...monthRange(m), { accountId: intent.accountId })) }));
    const income = sum(months, (x) => x.income);
    const spend = sum(months, (x) => x.spend);
    const net = cents(income - spend);
    const count = sum(months, (x) => x.count);
    const lead = months.length > 1
      ? `You took in ${money(income)} and spent ${money(spend)} over ${span}, ${net >= 0 ? 'keeping' : 'running short by'} ${money(Math.abs(net))}. That averages ${money(net / months.length, { sign: true })} a month.`
      : `In ${span} you took in ${money(income)} and spent ${money(spend)}.`;
    return {
      title: `Cash flow, ${span}`,
      lead,
      figure: money(net, { sign: true }),
      figureNote: 'net',
      rows: months.map((x) => ({ label: monthLabel(x.m), value: `${money(x.income, { whole: true })} in, ${money(x.spend, { whole: true })} out, ${money(x.net, { whole: true, sign: true })}`, href: txLink({ month: x.m }) })),
      link: txLink({ from, to }),
      linkText: `See the ${plural(count, 'row')}`,
    };
  }

  if (intent.type === 'spending' || intent.type === 'income') {
    const filter = { categoryId: intent.category || undefined, accountId: intent.accountId || undefined };
    const txs = txBetween(data, start, end, filter).filter(matches(intent));
    const months = monthsIn(from, to).map((m) => ({ m, ...totals(data, txs.filter((t) => monthOf(t.date) === m)) }));
    const isIncome = intent.type === 'income';
    const total = isIncome ? sum(months, (x) => x.income) : sum(months, (x) => x.spend);
    const what = intent.merchant ? `at ${intent.merchant}` : intent.category ? `on ${byId(data.categories, intent.category).name}` : '';
    const lead = isIncome
      ? `You took in ${money(total)} over ${span}.`
      : `You spent ${money(total)}${what ? ' ' + what : ''} over ${span}${txs.length ? `, across ${plural(txs.length, 'row')}` : ''}.`;
    const rows = months.length > 1
      ? months.map((x) => ({ label: monthLabel(x.m), value: money(isIncome ? x.income : x.spend), href: txLink({ month: x.m, cat: intent.category, q: intent.merchant }) }))
      : (isIncome ? [] : totals(data, txs).byCategory.slice(0, 6).map((c) => ({ label: c.category.name, value: money(c.amount), href: txLink({ ...base, cat: c.category.id, q: intent.merchant }) })));
    return {
      title: `${isIncome ? 'Income' : 'Spending'}${what ? ' ' + what : ''}, ${span}`,
      lead,
      figure: money(total),
      rows,
      link: txLink({ ...base, cat: intent.category || (isIncome ? 'income' : ''), q: intent.merchant, acct: intent.accountId }),
      linkText: `See the ${plural(txs.length, 'row')}`,
    };
  }

  if (intent.type === 'budget') {
    const b = budgetStatus(data, to);
    if (!b.rows.length) {
      return { title: `Budget, ${monthLabel(to)}`, lead: 'No budgets are set yet. Add monthly amounts on the Budgets page.', rows: [], link: '#/budgets', linkText: 'Open Budgets' };
    }
    const over = b.rows.filter((r) => r.state === 'over');
    const warn = b.rows.filter((r) => r.state === 'warn');
    const lead = `You've spent ${money(b.spentInBudgets)} of ${money(b.budgetTotal)} budgeted in ${monthName(to)}. `
      + (over.length ? `${plural(over.length, 'category is', 'categories are')} over.` : warn.length ? `${plural(warn.length, 'category is', 'categories are')} close to the limit.` : 'Everything is within budget.');
    return {
      title: `Budget, ${monthLabel(to)}`,
      lead,
      figure: `${Math.round(b.pct * 100)}%`,
      figureNote: 'of budget used',
      rows: [...over, ...warn].map((r) => ({ label: r.category.name, value: `${money(r.spent, { whole: true })} of ${money(r.budget, { whole: true })}`, href: txLink({ month: to, cat: r.category.id }) })),
      link: '#/budgets',
      linkText: 'Open Budgets',
    };
  }

  if (intent.type === 'networth') {
    const nw = netWorth(data, to);
    const prev = netWorth(data, addMonths(to, -1));
    const change = cents(nw.total - prev.total);
    return {
      title: `Net worth, ${monthLabel(to)}`,
      lead: `Your net worth at the end of ${monthName(to)} was ${money(nw.total)}, ${change >= 0 ? 'up' : 'down'} ${money(Math.abs(change))} from the month before.`,
      figure: money(nw.total, { whole: true }),
      rows: nw.groups.filter((g) => g.accounts.length).map((g) => ({ label: g.title, value: money(g.total, { whole: true }), href: '#/networth' })),
      link: '#/networth',
      linkText: 'Open Net worth',
    };
  }

  if (intent.type === 'top') {
    const txs = txBetween(data, start, end, { accountId: intent.accountId || undefined, categoryId: intent.category || undefined })
      .filter((t) => categoryOf(data, t).kind === 'expense' && t.amount < 0)
      .sort((a, b) => a.amount - b.amount)
      .slice(0, 6);
    return {
      title: `Biggest expenses, ${span}`,
      lead: txs.length ? `The largest was ${txs[0].description} at ${money(-txs[0].amount)}.` : `No expenses found for ${span}.`,
      rows: txs.map((t) => ({ label: `${t.description}`, value: `${money(-t.amount)} · ${sourceLabel(data, t)}`, href: txLink({ q: merchantKey(t.description), month: monthOf(t.date) }) })),
      link: txLink(base),
      linkText: 'See all rows',
    };
  }

  if (intent.type === 'balance') {
    const acct = byId(data.accounts, intent.accountId);
    if (!acct) return { title: 'Which account?', lead: 'Name an account, for example "What is the balance on Sapphire?"', rows: [] };
    const bal = balanceAt(data, acct.id, to);
    if (!bal) return { title: accountLabel(acct), lead: 'This account has no statement balance yet.', rows: [], link: `#/account/${acct.id}`, linkText: 'Open the account' };
    const owed = acct.kind === 'credit';
    return {
      title: accountLabel(acct),
      lead: `${owed ? 'You owed' : 'The balance was'} ${money(Math.abs(bal.amount))} as of ${bal.snapshot.periodEnd}${bal.carried ? ', the latest statement on file' : ''}.`,
      figure: money(owed ? -bal.amount : bal.amount),
      figureNote: owed ? 'owed' : '',
      rows: [],
      link: `#/account/${acct.id}`,
      linkText: 'Open the account',
    };
  }

  return {
    title: 'Try asking it this way',
    lead: 'Ledgey answers questions about cash flow, spending by category or shop, income, budgets, net worth, biggest expenses and account balances.',
    rows: EXAMPLES.map((e) => ({ label: e, value: '', ask: e })),
  };
}
