// Saves Ledgey's data in this browser's own storage (IndexedDB), on this device.
// Nothing is sent anywhere. At this size (thousands of rows, not millions)
// the whole dataset is loaded into memory at startup and written through on change.

import { emptyData, defaultCategories, defaultRules } from './model.js';

const DB_NAME = 'ledgey';
const DB_VERSION = 1;
const STORES = {
  accounts: 'id',
  batches: 'id',
  transactions: 'id',
  balances: 'id',
  categories: 'id',
  rules: 'id',
  profiles: 'accountId',
  settings: 'key',
};

let db = null;
export const data = emptyData();

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function load() {
  db = await open();
  const tx = db.transaction(Object.keys(STORES), 'readonly');
  const results = {};
  for (const name of Object.keys(STORES)) results[name] = await req(tx.objectStore(name).getAll());
  Object.assign(data, results);
  data.settings = Object.fromEntries(results.settings.map((s) => [s.key, s.value]));
  // First run: start with the default categories and rules.
  if (!data.categories.length) {
    data.categories = defaultCategories();
    data.rules = defaultRules();
    await putMany('categories', data.categories);
    await putMany('rules', data.rules);
  }
  return data;
}

// Writes records and keeps the in-memory copy in step.
export async function putMany(store, records) {
  if (!records.length) return;
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const r of records) os.put(r);
  await done(tx);
  const key = STORES[store];
  const list = data[store];
  for (const r of records) {
    const i = list.findIndex((x) => x[key] === r[key]);
    if (i >= 0) list[i] = r; else list.push(r);
  }
}

export function put(store, record) {
  return putMany(store, [record]);
}

export async function removeMany(store, keys) {
  if (!keys.length) return;
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const k of keys) os.delete(k);
  await done(tx);
  const key = STORES[store];
  const drop = new Set(keys);
  data[store] = data[store].filter((x) => !drop.has(x[key]));
}

export function remove(store, key) {
  return removeMany(store, [key]);
}

export async function setSetting(key, value) {
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  await done(tx);
  data.settings[key] = value;
}

// Saves several kinds of records in one go, all or nothing.
export async function saveBundle(bundle) {
  const names = Object.keys(bundle).filter((k) => bundle[k]?.length);
  if (!names.length) return;
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) for (const r of bundle[n]) tx.objectStore(n).put(r);
  await done(tx);
  for (const n of names) {
    const key = STORES[n];
    for (const r of bundle[n]) {
      const i = data[n].findIndex((x) => x[key] === r[key]);
      if (i >= 0) data[n][i] = r; else data[n].push(r);
    }
  }
}

export function snapshot() {
  return {
    app: 'ledgey',
    exportedAt: new Date().toISOString(),
    accounts: data.accounts,
    batches: data.batches,
    transactions: data.transactions,
    balances: data.balances,
    categories: data.categories,
    rules: data.rules,
    profiles: data.profiles,
    settings: Object.entries(data.settings).map(([key, value]) => ({ key, value })),
  };
}

// Replaces everything with the contents of a backup.
export async function replaceAll(backup) {
  const names = Object.keys(STORES);
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) {
    const os = tx.objectStore(n);
    os.clear();
    for (const r of backup[n] || []) os.put(r);
  }
  await done(tx);
  await load();
}

export async function wipe() {
  await replaceAll({});
}

// Asks the browser not to clear Ledgey's storage when space runs low.
export async function askToPersist() {
  if (!navigator.storage?.persist) return null;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function isPersisted() {
  return navigator.storage?.persisted ? navigator.storage.persisted() : null;
}
