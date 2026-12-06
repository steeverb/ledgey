import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lock, unlock } from '../js/crypto.js';

test('backup locks and unlocks with the passphrase, and refuses a wrong one', async () => {
  const data = { accounts: [{ id: 'a', name: 'Checking' }], transactions: [{ id: 't', amount: -12.5 }] };
  const text = await lock(data, 'correct horse battery');
  assert.ok(!text.includes('Checking'), 'file holds no plain text');
  assert.deepEqual(await unlock(text, 'correct horse battery'), data);
  await assert.rejects(() => unlock(text, 'wrong'));
});
