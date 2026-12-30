// The number of each account, which says who may keep covers online.
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, test } from 'vitest';
import { MAX_COVER_ACCOUNTS } from '../../server/sync-protocol';
import { DirectoryCore } from '../../sync-worker/directory-core';
import { nodeSql } from './node-sql';

let db: DatabaseSync;
const start = () => new DirectoryCore(nodeSql(db).sql);
const ordinals = () =>
  db.prepare('SELECT google_sub AS who, ordinal FROM accounts ORDER BY ordinal').all();

beforeEach(() => {
  db = new DatabaseSync(':memory:');
});

test('the first forty may keep covers, the next one not, whoever leaves', () => {
  const directory = start();
  const ids: string[] = [];
  for (let i = 1; i <= MAX_COVER_ACCOUNTS + 1; i++) {
    const signedIn = directory.signIn(`person ${i}`, `token ${i}`, 200);
    if (signedIn !== 'full') ids.push(signedIn.accountId);
  }
  expect(directory.session('token 1')).toMatchObject({ covers: true });
  expect(directory.session(`token ${MAX_COVER_ACCOUNTS}`)).toMatchObject({ covers: true });
  const next = `token ${MAX_COVER_ACCOUNTS + 1}`;
  expect(directory.session(next)).toMatchObject({ covers: false });

  // The very last one leaves and comes back: its number is not given out again.
  expect(directory.deleteAccount(next, ids.at(-1)!)).toBe('deleted');
  expect(directory.deleteAccount('token 1', ids[0]!)).toBe('deleted');
  directory.signIn('person 1', 'token new', 200);
  expect(directory.session('token new')).toMatchObject({ covers: false });
  expect(ordinals().at(-1)).toEqual({ who: 'person 1', ordinal: MAX_COVER_ACCOUNTS + 2 });
});

test('signing in again keeps the number', () => {
  const directory = start();
  for (const token of ['one', 'two']) directory.signIn('ann', token, 200);
  directory.signIn('bob', 'three', 200);
  expect(ordinals()).toEqual([
    { who: 'ann', ordinal: 1 },
    { who: 'bob', ordinal: 2 },
  ]);
});

test('accounts from before get theirs by age, once', () => {
  // As the Worker of before made them.
  db.exec(`CREATE TABLE accounts (
    id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)`);
  const insert = (who: string, created: number) =>
    db
      .prepare('INSERT INTO accounts (id, google_sub, created) VALUES (?, ?, ?)')
      .run(`id of ${who}`, who, created);
  insert('young', 300);
  insert('old', 100);
  insert('middle', 200);
  start();
  const first = [
    { who: 'old', ordinal: 1 },
    { who: 'middle', ordinal: 2 },
    { who: 'young', ordinal: 3 },
  ];
  expect(ordinals()).toEqual(first);

  // The object starts many times a day: then nothing is written, and no account is read.
  const changes = () => db.prepare('SELECT total_changes() AS n').get()!.n;
  const before = changes();
  start();
  expect(changes()).toBe(before);
  expect(ordinals()).toEqual(first);
  const plan = db
    .prepare('EXPLAIN QUERY PLAN SELECT id FROM accounts WHERE ordinal IS NULL ORDER BY created')
    .all();
  expect(JSON.stringify(plan)).toContain('SEARCH accounts USING INDEX accounts_ordinal');

  // Made by the Worker of before, should it have come back for a while.
  insert('while it was back', 50);
  start();
  expect(ordinals()).toEqual([...first, { who: 'while it was back', ordinal: 4 }]);
});
