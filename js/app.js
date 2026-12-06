// Ledgey's shell: header, sidebar, routing between screens, and shared helpers.

import * as store from './store.js';
import { esc, monthLabel, addMonths, todayISO, monthOf } from './util.js';
import { monthsWithData } from './model.js';

import * as overview from './views/overview.js';
import * as budgets from './views/budgets.js';
import * as trends from './views/trends.js';
import * as transactions from './views/transactions.js';
import * as categories from './views/categories.js';
import * as networth from './views/networth.js';
import * as accounts from './views/accounts.js';
import * as balances from './views/balances.js';
import * as account from './views/account.js';
import * as importer from './views/import.js';
import * as ask from './views/ask.js';
import * as settings from './views/settings.js';

const ICONS = {
  overview: '<rect x="1" y="1" width="7" height="7"/><rect x="10" y="1" width="7" height="7"/><rect x="1" y="10" width="7" height="7"/><rect x="10" y="10" width="7" height="7"/>',
  budgets: '<rect x="1" y="3" width="16" height="3" rx="1.5"/><rect x="1" y="8" width="11" height="3" rx="1.5"/><rect x="1" y="13" width="14" height="3" rx="1.5"/>',
  trends: '<rect x="1" y="10" width="3" height="7"/><rect x="6" y="6" width="3" height="11"/><rect x="11" y="8" width="3" height="9"/><rect x="15" y="3" width="2.5" height="14"/>',
  transactions: '<rect x="1" y="2" width="16" height="2"/><rect x="1" y="8" width="16" height="2"/><rect x="1" y="14" width="16" height="2"/>',
  categories: '<circle cx="5" cy="5" r="3.5"/><circle cx="13" cy="5" r="3.5"/><circle cx="5" cy="13" r="3.5"/><circle cx="13" cy="13" r="3.5"/>',
  networth: '<polygon points="1,15 6,9 10,12 17,3 17,17 1,17"/>',
  accounts: '<rect x="1" y="3" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="1" y="6" width="16" height="2.5"/>',
  balances: '<rect x="1" y="2" width="16" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9h8M9 5v8" stroke="currentColor" stroke-width="2"/>',
  import: '<polygon points="9,12 4,7 7.5,7 7.5,1 10.5,1 10.5,7 14,7"/><rect x="1" y="14" width="16" height="3"/>',
  ask: '<path d="M2 3h14v9H8l-4 4v-4H2z"/>',
  settings: '<circle cx="9" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 0h2v3H8zM8 15h2v3H8zM0 8h3v2H0zM15 8h3v2h-3z"/>',
};

const NAV = [
  { group: 'Spending' },
  { id: 'overview', label: 'Overview', view: overview },
  { id: 'budgets', label: 'Budgets', view: budgets },
  { id: 'trends', label: 'Trends', view: trends },
  { id: 'transactions', label: 'Transactions', view: transactions },
  { id: 'categories', label: 'Categories', view: categories },
  { group: 'Wealth' },
  { id: 'networth', label: 'Net worth', view: networth },
  { id: 'accounts', label: 'Accounts', view: accounts },
  { id: 'balances', label: 'Update balances', view: balances },
  { group: 'Data' },
  { id: 'import', label: 'Import', view: importer },
  { id: 'ask', label: 'Ask', view: ask },
  { id: 'settings', label: 'Settings', view: settings },
];

const ROUTES = { account };
for (const n of NAV) if (n.id) ROUTES[n.id] = n.view;

const state = {
  month: null,
  route: 'overview',
  arg: null,
  params: new URLSearchParams(),
};

function defaultMonth() {
  const months = monthsWithData(store.data);
  const now = monthOf(todayISO());
  if (!months.length) return now;
  const latest = months[months.length - 1];
  return latest > now ? now : latest;
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '') || 'overview';
  const [path, query] = h.split('?');
  const [route, arg] = path.split('/');
  state.route = ROUTES[route] ? route : 'overview';
  state.arg = arg ? decodeURIComponent(arg) : null;
  state.params = new URLSearchParams(query || '');
  const m = state.params.get('month');
  if (m && /^\d{4}-\d{2}$/.test(m)) state.month = m;
}

function shell() {
  const navHtml = NAV.map((n) => {
    if (n.group) return `<div class="group">${esc(n.group)}</div>`;
    const on = state.route === n.id || (state.route === 'account' && n.id === 'accounts');
    return `<a href="#/${n.id}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">${ICONS[n.id]}</svg>${esc(n.label)}</a>`;
  }).join('');
  const owner = store.data.settings.ownerName;
  return `
  <header class="top">
    <div class="brand">
      <button class="icon-btn menu-btn" data-action="menu" aria-label="Menu">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="#fff" aria-hidden="true"><rect y="2" width="16" height="2"/><rect y="7" width="16" height="2"/><rect y="12" width="16" height="2"/></svg>
      </button>
      <b>Ledgey</b><span>${owner ? esc(owner) + "'s copy, stored on this device only" : 'Stored on this device only'}</span>
    </div>
    <div class="month-nav">
      <button class="icon-btn" data-action="prev-month" aria-label="Previous month">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><polygon points="10,1 10,13 3,7" fill="#fff"/></svg>
      </button>
      <div class="label" aria-live="polite">${esc(monthLabel(state.month))}</div>
      <button class="icon-btn" data-action="next-month" aria-label="Next month">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><polygon points="4,1 4,13 11,7" fill="#fff"/></svg>
      </button>
    </div>
    <a class="import-btn btn" href="#/import">Import</a>
  </header>
  <div class="layout">
    <nav class="side" aria-label="Sections">${navHtml}
      <div class="foot">Your data stays in this browser on this device. Back it up from Settings.</div>
    </nav>
    <div class="scrim" data-action="menu"></div>
    <main id="main" tabindex="-1"></main>
  </div>`;
}

let toastTimer = null;
export function toast(message, action) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').addEventListener('click', async () => { el.remove(); await action.run(); });
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), action ? 9000 : 3500);
}

function ctx() {
  return {
    data: store.data,
    store,
    month: state.month,
    arg: state.arg,
    params: state.params,
    today: todayISO(),
    go: (hash) => { location.hash = hash; },
    refresh: render,
    rerender,
    toast,
    setMonth: (m) => { state.month = m; render(); },
  };
}

function render() {
  const root = document.getElementById('app');
  const scrollY = window.scrollY;
  root.innerHTML = shell();
  const main = document.getElementById('main');
  const view = ROUTES[state.route];
  const c = ctx();
  try {
    main.innerHTML = view.render(c);
    view.bind?.(main, c);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h2>Something went wrong on this page</h2><p class="muted">${esc(e.message)}</p></div>`;
  }
  document.title = `Ledgey · ${view.title || ''}`;
  window.scrollTo(0, render.keepScroll ? scrollY : 0);
  render.keepScroll = false;
}
// Re-render without jumping to the top (after an edit on the same page).
export function rerender() {
  render.keepScroll = true;
  render();
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-action]');
  if (!t) {
    if (e.target.closest('.side a')) document.body.classList.remove('menu-open');
    return;
  }
  const a = t.dataset.action;
  if (a === 'menu') document.body.classList.toggle('menu-open');
  if (a === 'prev-month') { state.month = addMonths(state.month, -1); render.keepScroll = true; render(); }
  if (a === 'next-month') { state.month = addMonths(state.month, 1); render.keepScroll = true; render(); }
});

window.addEventListener('hashchange', () => {
  parseHash();
  document.body.classList.remove('menu-open');
  render();
});

async function start() {
  try {
    await store.load();
  } catch (e) {
    document.getElementById('app').innerHTML = `<div class="card" style="margin:24px"><h2>Ledgey can't open its storage</h2>
      <p>${esc(e.message)}</p><p class="muted">Private browsing windows block storage. Open Ledgey in a normal window.</p></div>`;
    return;
  }
  state.month = defaultMonth();
  parseHash();
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
