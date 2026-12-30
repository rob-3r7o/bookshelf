// What the Directory keeps for a moment but must not be able to read: the email address of a sign-in
// that waits for its code, and network addresses. Cloudflare can bring a database back as it was up
// to 30 days ago, so deleting them there would not be enough. The keys come from the client secret.

const bytes = (text: string) => new TextEncoder().encode(text);
const toText = (data: Uint8Array) => btoa(String.fromCharCode(...data));
const fromText = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

const keyFor = async (secret: string, purpose: string) =>
  crypto.subtle.digest('SHA-256', bytes(`bookshelf ${purpose}:${secret}`));

export async function seal(text: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    await keyFor(secret, 'email'),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes(text));
  return `${toText(iv)}.${toText(new Uint8Array(sealed))}`;
}

export async function unseal(sealed: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    await keyFor(secret, 'email'),
    'AES-GCM',
    false,
    ['decrypt'],
  );
  const [iv = '', data = ''] = sealed.split('.');
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromText(iv) }, key, fromText(data)),
  );
}

/** One connection has a whole IPv6 network (its first half) to choose addresses from: it counts as one. */
export function networkOf(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [start = '', end] = address.toLowerCase().split('::');
  const groups = start === '' ? [] : start.split(':');
  const after = end ? end.split(':') : [];
  while (end !== undefined && groups.length + after.length < 8) groups.push('0');
  const all = [...groups, ...after].map((group) => group.replace(/^0+(?=.)/, ''));
  return `${all.slice(0, 4).join(':')}::/64`;
}

export async function addressHash(address: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    await keyFor(secret, 'address'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toText(new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(networkOf(address)))));
}
