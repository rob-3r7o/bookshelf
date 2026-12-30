// Each row of the table in plans/sync/covers-stored.md, "Device: ordered table, first match wins".
import { describe, expect, test } from 'vitest';
import { COVER_ROW_BYTES, MAX_COVERS, MAX_COVERS_BYTES } from '../../../../server/sync-protocol';
import {
  decide,
  isRoomFor,
  roomFor,
  type CoverHere,
  type NoteKind,
} from '../../../../src/logic/sync/covers/covers-table';

const none: CoverHere = {
  id: 1,
  uuid: 'u',
  title: 'Dune',
  token: null,
  own: null,
  agreed: null,
  sent: null,
  removed: false,
  chosen: false,
  note: null,
};
const mine: CoverHere = { ...none, token: 'g0/a', own: { digest: 'A', size: 10, flaw: null } };
const online = (digest: string, rev: number) => ({ digest, rev, size: 10 });
const agreed = (rev: number, token = 'g0/a') => ({ ...mine, agreed: { token, rev } });
const noted = (kind: NoteKind, rev: number, here = mine) => ({ ...here, note: { kind, rev } });

describe('no picture here', () => {
  test('removed by the reader: stays without, whatever is online', () => {
    for (const there of [undefined, online('B', 3)])
      expect(decide({ ...none, removed: true }, there)).toEqual({ do: 'leave', why: 'removed' });
    // Also when both had it before.
    const before = { ...none, removed: true, agreed: { token: 'g0/a', rev: 3 } };
    expect(decide(before, online('A', 3)).do).toBe('leave');
  });
  test('none online: nothing', () => expect(decide(none, undefined)).toEqual({ do: 'nothing' }));
  test('one online: fetch, also when a file that was agreed got lost here', () => {
    const there = online('B', 3);
    expect(decide(none, there)).toEqual({ do: 'fetch', online: there });
    expect(decide({ ...none, agreed: { token: 'g0/a', rev: 3 } }, there).do).toBe('fetch');
  });
  test('one that cannot be shown here is not fetched again; the next one is', () => {
    expect(decide(noted('unusable', 3, none), online('B', 3)).do).toBe('leave');
    expect(decide(noted('unusable', 3, none), online('C', 4)).do).toBe('fetch');
  });
});

describe('a picture here', () => {
  test('the same online: agreed, whatever was before', () => {
    for (const here of [mine, agreed(1), noted('question', 3), { ...mine, chosen: true }])
      expect(decide(here, online('A', 3))).toEqual({ do: 'agree', rev: 3 });
  });
  test.each(['too-big', 'unsupported'] as const)('%s: stays here', (flaw) => {
    const here = { ...mine, own: { digest: 'A', size: 10, flaw } };
    expect(decide(here, undefined)).toEqual({ do: 'leave', why: flaw });
    for (const one of [here, { ...here, agreed: { token: 'g0/a', rev: 1 } }])
      expect(decide(one, online('B', 3))).toEqual({ do: 'leave', why: flaw });
  });
  test('never agreed, none online: send as new', () =>
    expect(decide(mine, undefined)).toEqual({ do: 'send', replaces: 0 }));
  test('as agreed, on both sides: nothing, and it is not even read', () =>
    expect(decide({ ...agreed(3), own: null }, online('A', 3))).toEqual({ do: 'nothing' }));
  test('as agreed, and a newer one online: fetch', () => {
    const there = online('B', 4);
    expect(decide(agreed(3), there)).toEqual({ do: 'fetch', online: there });
    expect(decide(noted('unusable', 4, agreed(3)), there).do).toBe('leave');
  });
  test('changed by the reader since, and online as agreed: send in its place', () => {
    const here = { ...agreed(3, 'g0/before'), chosen: true };
    expect(decide(here, online('B', 3))).toEqual({ do: 'send', replaces: 3 });
    // Both sides have changed.
    expect(decide(here, online('C', 4))).toEqual({ do: 'leave', why: 'question' });
  });
  test('any other difference: the question', () => {
    const question = { do: 'leave', why: 'question' };
    expect(decide(mine, online('B', 3))).toEqual(question);
    // Another part of the app has found it: nobody chose it.
    expect(decide(agreed(3, 'g0/before'), online('B', 3))).toEqual(question);
    // Chosen, but what is online nobody here has ever seen.
    expect(decide({ ...mine, chosen: true }, online('B', 3))).toEqual(question);
  });
  test('its digest is found out first', () =>
    expect(decide({ ...mine, own: null }, online('B', 3))).toEqual({ do: 'look' }));
});

describe('the answers count for exactly the pair that was shown', () => {
  test.each<[NoteKind, string]>([
    ['use-online', 'fetch'],
    ['use-mine', 'send'],
    ['left', 'leave'],
  ])('%s', (kind, what) => {
    const decision = decide(noted(kind, 3), online('B', 3));
    expect(decision.do).toBe(what);
    if (decision.do === 'send') expect(decision.replaces).toBe(3);
    expect(decide(noted(kind, 3), online('C', 4))).toEqual({ do: 'leave', why: 'question' });
  });
});

test('an answer that got lost: what was sent has arrived, and the reader has gone on from it', () => {
  const sent = { token: 'g0/before', digest: 'B', from: 2, to: 3 };
  const here = { ...agreed(1, 'g0/first'), sent };
  expect(decide({ ...here, chosen: true }, online('B', 3))).toEqual({ do: 'send', replaces: 3 });
  expect(decide(here, online('B', 3))).toEqual({ do: 'leave', why: 'question' });
  // It did not arrive, or something else came after it.
  expect(decide({ ...here, chosen: true }, online('C', 4)).do).toBe('leave');
  // The same picture, but with a rev that this sending cannot have given it.
  for (const rev of [2, 4])
    expect(decide({ ...here, chosen: true }, online('B', rev)).do).toBe('leave');
});

test('room: a smaller one needs none, and what it frees is not reckoned here', () => {
  const more = roomFor(10, undefined);
  expect(more).toEqual({ bytes: COVER_ROW_BYTES + 10, count: 1 });
  const used = { bytes: MAX_COVERS_BYTES - COVER_ROW_BYTES - 10, count: MAX_COVERS - 1 };
  expect(isRoomFor(used, more)).toBe(true);
  expect(isRoomFor(used, roomFor(11, undefined))).toBe(false);
  expect(isRoomFor({ bytes: 0, count: MAX_COVERS }, more)).toBe(false);
  const full = { bytes: MAX_COVERS_BYTES, count: MAX_COVERS };
  expect(roomFor(5, online('A', 1))).toEqual({ bytes: 0, count: 0 });
  expect(isRoomFor(full, roomFor(10, online('A', 1)))).toBe(true);
  expect(isRoomFor(full, roomFor(11, online('A', 1)))).toBe(false);
});
