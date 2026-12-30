import { expect, test } from 'vitest';
import { addressHash, networkOf } from '../../server/seal';

test('an IPv6 network counts as one address, an IPv4 address as itself', () => {
  expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
  expect(networkOf('::ffff:203.0.113.7')).toBe('::ffff:203.0.113.7');
  expect(networkOf('')).toBe('');
  const one = networkOf('2001:db8:0:12:aaaa:bbbb:cccc:dddd');
  expect(one).toBe('2001:db8:0:12::/64');
  for (const same of ['2001:DB8:0000:0012::1', '2001:db8:0:12::', '2001:db8::12:0:0:0:9'])
    expect(networkOf(same)).toBe(one);
  for (const other of ['2001:db8:0:13::1', '2001:db8::12', '::1', 'fe80::12'])
    expect(networkOf(other)).not.toBe(one);
  expect(networkOf('::1')).toBe('0:0:0:0::/64');
});

test('only a keyed hash of it is given on', async () => {
  const hash = await addressHash('2001:db8:0:12::1', 'secret');
  expect(await addressHash('2001:db8:0:12:9::7', 'secret')).toBe(hash);
  expect(await addressHash('2001:db8:0:13::1', 'secret')).not.toBe(hash);
  expect(await addressHash('2001:db8:0:12::1', 'another')).not.toBe(hash);
  expect(hash).not.toContain('db8');
});
