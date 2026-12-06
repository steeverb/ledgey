// Encrypted backups. A backup file holds all of Ledgey's data, locked with a
// passphrase you choose (AES-GCM, key derived with PBKDF2-SHA256).
// Without the passphrase the file can't be read, by anyone, including you.

const ITERATIONS = 310000;

function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function keyFrom(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function lock(data, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(passphrase, salt, ITERATIONS);
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return JSON.stringify({ app: 'ledgey', version: 1, iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64(sealed) });
}

export async function unlock(fileText, passphrase) {
  let wrapper;
  try {
    wrapper = JSON.parse(fileText);
  } catch {
    throw new Error('This is not a Ledgey backup file.');
  }
  if (wrapper.app !== 'ledgey') throw new Error('This is not a Ledgey backup file.');
  const key = await keyFrom(passphrase, unb64(wrapper.salt), wrapper.iterations || ITERATIONS);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(wrapper.iv) }, key, unb64(wrapper.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('That passphrase does not open this backup.');
  }
}
