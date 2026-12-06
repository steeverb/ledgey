// Settings: whose copy this is, Ollama, backups, sample data, and starting over.

import { esc, plural, todayISO } from '../util.js';
import { ollamaStatus } from '../ask.js';
import { lock, unlock } from '../crypto.js';
import { head, holderOptions, download } from './parts.js';
import { buildSample, isSample } from '../sample.js';

export const title = 'Settings';
export const VERSION = '1.0.1';
let ollama = null;
let persisted = null;

export function render(c) {
  const s = c.data.settings;
  const d = c.data;
  const hasSample = d.accounts.some(isSample);
  return head('Settings', `Ledgey ${VERSION}`)
    + `<section class="card" style="margin-top:14px"><h2>This copy</h2>
      <form class="form" data-form="me" style="margin-top:10px">
        <label>Your first name<input name="ownerName" value="${esc(s.ownerName || '')}" placeholder="Shown in the header"></label>
        <label>Default cardholder for new rows<select name="defaultHolder">${holderOptions(s.defaultHolder || 'me')}</select></label>
        <button class="btn">Save</button>
      </form>
      <p class="note" style="margin-top:10px">This copy holds ${plural(d.accounts.length, 'account')}, ${plural(d.transactions.length, 'row')} and ${plural(d.balances.length, 'statement balance')}.
      ${persisted === true ? 'The browser has agreed to keep this storage.' : persisted === false ? 'The browser may clear this storage if the device runs low on space, so keep a backup.' : ''}</p>
    </section>

    <section class="card"><h2>Questions with Ollama</h2>
      <p class="muted" style="margin-top:6px">Optional. With Ollama running on this Mac, the Ask page understands freer phrasing. Ollama sees your question plus category and account names. It never sees amounts or rows.</p>
      <form class="form" data-form="ollama" style="margin-top:10px">
        <label class="check" style="flex-direction:row"><input type="checkbox" name="ollamaOn" ${s.ollamaOn ? 'checked' : ''}> Use Ollama</label>
        <label>Address<input name="ollamaUrl" value="${esc(s.ollamaUrl || 'http://localhost:11434')}"></label>
        <label>Model<input name="ollamaModel" value="${esc(s.ollamaModel || 'llama3.2')}" list="ollama-models"></label>
        <datalist id="ollama-models">${(ollama?.models || []).map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
        <div class="row"><button class="btn">Save</button><button type="button" class="btn" data-action="test-ollama">Test connection</button></div>
      </form>
      ${ollama ? `<div class="notice ${ollama.ok ? 'good' : 'bad'}" style="margin-top:10px">${ollama.ok ? `Connected. Models on this Mac: ${esc(ollama.models.join(', ') || 'none yet')}.` : `${esc(ollama.error)} Check that Ollama is running and allows this site (see the README, "Ollama").`}</div>` : ''}
    </section>

    <section class="card"><h2>Backups</h2>
      <p class="muted" style="margin-top:6px">Your data lives only in this browser on this device. A backup is one file, locked with a passphrase you choose. Keep it somewhere safe, such as iCloud Drive. Without the passphrase nobody can open it, including you.</p>
      <form class="form" data-form="backup" style="margin-top:10px">
        <label>Passphrase<input type="password" name="p1" autocomplete="new-password" minlength="10" required></label>
        <label>Type it again<input type="password" name="p2" autocomplete="new-password" minlength="10" required></label>
        <button class="btn primary">Download backup</button>
      </form>
      <form class="form" data-form="restore" style="margin-top:16px">
        <label>Backup file<input type="file" name="file" accept=".ledgey,application/json" required></label>
        <label>Passphrase<input type="password" name="p" autocomplete="current-password" required></label>
        <button class="btn">Restore</button>
      </form>
      <p class="note">Restoring replaces everything in this copy with the backup's contents.</p>
    </section>

    <section class="card" id="sample"><h2>Sample data</h2>
      <p class="muted" style="margin-top:6px">Made-up accounts and six months of rows, to look around before importing your own files. Sample accounts are marked and can be removed in one step.</p>
      <div class="row" style="margin-top:10px">${hasSample
        ? '<button class="btn" data-action="clear-sample">Remove sample data</button>'
        : `<button class="btn" data-action="load-sample" ${d.accounts.length ? 'disabled title="Only on an empty copy"' : ''}>Load sample data</button>`}</div>
      ${!hasSample && d.accounts.length ? '<p class="note">Sample data only loads into an empty copy, so it never mixes with your own.</p>' : ''}
    </section>

    <section class="card"><h2>Start over</h2>
      <p class="muted" style="margin-top:6px">Deletes every account, row, balance and setting in this copy. Download a backup first if you might want it back.</p>
      <div class="row" style="margin-top:10px"><button class="btn danger" data-action="wipe">Delete everything</button></div>
    </section>`;
}

export function bind(root, c) {
  const { store } = c;
  if (persisted === null) store.isPersisted().then((v) => { if (v !== null) { persisted = v; c.rerender(); } });

  root.querySelector('[data-form="me"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await store.setSetting('ownerName', String(fd.get('ownerName')).trim());
    await store.setSetting('defaultHolder', fd.get('defaultHolder'));
    c.toast('Saved.');
    c.rerender();
  });

  root.querySelector('[data-form="ollama"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await store.setSetting('ollamaOn', !!fd.get('ollamaOn'));
    await store.setSetting('ollamaUrl', String(fd.get('ollamaUrl')).trim() || 'http://localhost:11434');
    await store.setSetting('ollamaModel', String(fd.get('ollamaModel')).trim() || 'llama3.2');
    c.toast('Saved.');
    c.rerender();
  });

  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'test-ollama') {
      const url = root.querySelector('[name="ollamaUrl"]').value;
      ollama = await ollamaStatus({ url });
      c.rerender();
    }
    if (a === 'load-sample') {
      const bundle = buildSample(todayISO(), c.data.categories);
      await store.saveBundle(bundle);
      c.toast('Sample data loaded.');
      c.go('#/overview');
    }
    if (a === 'clear-sample') {
      const d = c.data;
      const ids = new Set(d.accounts.filter(isSample).map((x) => x.id));
      await store.removeMany('transactions', d.transactions.filter((t) => ids.has(t.accountId)).map((t) => t.id));
      await store.removeMany('balances', d.balances.filter((t) => ids.has(t.accountId)).map((t) => t.id));
      await store.removeMany('batches', d.batches.filter((t) => ids.has(t.accountId)).map((t) => t.id));
      await store.removeMany('profiles', [...ids]);
      await store.removeMany('accounts', [...ids]);
      c.toast('Sample data removed.');
      c.rerender();
    }
    if (a === 'wipe') {
      if (!confirm('Delete everything in this copy of Ledgey?')) return;
      if (prompt('Type DELETE to confirm') !== 'DELETE') return;
      await store.wipe();
      c.toast('Everything was deleted.');
      c.go('#/overview');
    }
  });

  root.querySelector('[data-form="backup"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get('p1') !== fd.get('p2')) { c.toast("The two passphrases don't match."); return; }
    const text = await lock(store.snapshot(), fd.get('p1'));
    download(`ledgey-backup-${todayISO()}.ledgey`, text);
    e.target.reset();
    c.toast('Backup downloaded.');
  });

  root.querySelector('[data-form="restore"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const backup = await unlock(await fd.get('file').text(), fd.get('p'));
      if (!confirm(`Replace everything in this copy with the backup from ${String(backup.exportedAt || '').slice(0, 10)}?`)) return;
      await store.replaceAll(backup);
      c.toast('Backup restored.');
      c.go('#/overview');
    } catch (err) {
      c.toast(err.message);
    }
  });
}
