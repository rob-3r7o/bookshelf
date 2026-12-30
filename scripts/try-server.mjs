// Tries the server part in Cloudflare's own runtime, with the Google of scripts/fake-google.mjs:
// node scripts/try-server.mjs. It starts and stops everything it needs, on ports 8790 and 8797 to 8799,
// and keeps its databases in build/try-server. Needs a build of the app in dist/.
/* global fetch, crypto */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import process from 'node:process';
import console from 'node:console';
import { digestOf, readBundle, writeBundle } from '../server/cover-bundle.ts';

const SITE = 'http://localhost:8798';
/** The rules of the library by themselves (scripts/try-library.mjs). */
const TRY = 'http://localhost:8797';
const STATE = 'build/try-server';
rmSync(STATE, { recursive: true, force: true });
const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };
let log = '';
const started = [
  ['node', 'scripts/fake-google.mjs', '8790'],
  ['npx', 'wrangler', 'dev', '-c', 'sync-worker/wrangler.jsonc', '--port', '8799'].concat([
    '--inspector-port',
    '9331',
    '--persist-to',
    STATE,
  ]),
  ['npx', 'wrangler', 'dev', '-c', 'scripts/try-library.jsonc', '--port', '8797'].concat([
    '--inspector-port',
    '9333',
    '--persist-to',
    `${STATE}/try-library`,
  ]),
  ['npx', 'wrangler', 'pages', 'dev', '--port', '8798', '--inspector-port', '9332'].concat(
    ['--persist-to', `${STATE}/worker`],
    ['SITE_ORIGIN=' + SITE, 'GOOGLE_CLIENT_SECRET=x', 'FAKE_GOOGLE=http://localhost:8790'].flatMap(
      (value) => ['--binding', value],
    ),
  ),
].map(([command, ...args]) => {
  const child = spawn(command, args, { env, detached: true });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (log += text));
  return child;
});
const stop = () => {
  for (const child of started)
    try {
      process.kill(-child.pid);
    } catch {
      // Gone already.
    }
};
process.on('exit', stop);

let failed = 0;
const check = (what, right, got) => {
  if (!right) failed++;
  console.log(`${right ? 'ok  ' : 'FAIL'} ${what}${right ? '' : `: ${JSON.stringify(got)}`}`);
};
const up = async (address) => {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(address).then(
        () => true,
        () => false,
      )
    )
      return;
    await wait(500);
  }
  throw new Error(`${address} did not start\n${log.slice(-3000)}`);
};

const jar = new Map();
async function ask(method, path, headers = {}, body) {
  const response = await fetch(path.startsWith('http') ? path : SITE + path, {
    method,
    redirect: 'manual',
    headers: {
      Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
      ...(method === 'GET' ? {} : { Origin: SITE, 'Content-Type': 'application/json' }),
      ...headers,
    },
    body,
  });
  for (const line of response.headers.getSetCookie()) {
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
    if (line.includes('Max-Age=0')) jar.delete(name);
    else jar.set(name, value);
  }
  return response;
}

async function signIn() {
  const { url } = await (await ask('POST', '/api/auth/start', {}, '{}')).json();
  const back = (await ask('GET', url)).headers.get('Location');
  await ask('GET', back);
  return (await (await ask('GET', '/api/auth/session')).json()).accountId;
}

try {
  await Promise.all([
    up('http://localhost:8790/keys'),
    up('http://localhost:8799'),
    up(TRY),
    up(SITE),
  ]);
  await wait(1500);
  const errors = await (await fetch(`${TRY}/errors`)).json();
  for (const [what, { same, after }] of Object.entries(errors))
    check(`${what}: an error at any of ${same} statements undoes all`, !after && same > 4, after);
  const costs = await (await fetch(`${TRY}/costs`)).json();
  console.log(`     2,000 covers of 25 KB: ${JSON.stringify(costs)}`);
  check('they take no more than is counted for them', costs.full < costs.room.bytes);
  check('deleting them all writes next to nothing', costs.clear.written < 10, costs.clear);

  const accountId = await signIn();
  check('signed in', typeof accountId === 'string', accountId);
  const health = await (await ask('GET', '/api/health')).json();
  check('both databases answer', health.ok === true, health);
  const joined = await ask('POST', '/api/sync/join', { 'X-Bookshelf-Account': accountId });
  const { device } = await joined.json();
  check('joined', joined.status === 200, joined.status);
  const me = { 'X-Bookshelf-Account': accountId, 'X-Bookshelf-Device': device };

  const bytes = crypto.getRandomValues(new Uint8Array(65536));
  const copy = new Uint8Array(5 * 1024 * 1024).map((_, i) => bytes[i % 65536] ^ (i >> 16));
  const save = (number) => ({
    ...me,
    'Content-Type': 'application/octet-stream',
    'X-Bookshelf-Seq': String(number + 1),
    'X-Bookshelf-Op': `operation-${number}`,
    'X-Bookshelf-Kind': 'save',
    'X-Bookshelf-Number': String(number),
    'X-Bookshelf-Generation': '0',
    'X-Bookshelf-Schema': '8',
  });
  for (let number = 0; number < 6; number++) {
    const from = Date.now();
    const saved = await ask('PUT', '/api/sync/copy', save(number), copy);
    const text = await saved.text();
    check(`5 MB saved in ${Date.now() - from} ms`, saved.status === 200, text);
  }
  const again = await ask('PUT', '/api/sync/copy', save(5), copy);
  check('the same save again', (await again.json()).number === 6, again.status);
  const read = await ask('GET', '/api/sync/copy?number=6', me);
  const got = new Uint8Array(await read.arrayBuffer());
  check('read back the same', got.length === copy.length && got.every((b, i) => b === copy[i]));
  const { copies } = await (await ask('GET', '/api/sync/copies', me)).json();
  check('kept is what there is room for', copies.map((c) => c.number).join() === '6,5', copies);
  const big = await ask('PUT', '/api/sync/copy', save(6), new Uint8Array(copy.length + 1));
  check('more than 5 MB is refused', big.status === 413, big.status);

  // 500 covers of 70 KB, as many as may be sent in a day: the last sixty after a deleting.
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const cover = async (n) => {
    const bytes = copy.slice(n * 7, n * 7 + 70_000);
    return { uuid: uuid(n), rev: 0, digest: await digestOf(bytes), bytes };
  };
  const about = (epoch, more = {}) => ({ ...me, 'X-Bookshelf-Covers-Epoch': epoch, ...more });
  const send = (epoch, listRev, bundle) =>
    ask(
      'PUT',
      '/api/sync/covers',
      about(epoch, {
        'Content-Type': 'application/octet-stream',
        'X-Bookshelf-Covers-Rev': String(listRev),
      }),
      bundle,
    );
  const list = async (epoch) => (await ask('GET', '/api/sync/covers', about(epoch))).json();
  /** How many of forty covers were taken. */
  const sendForty = async (epoch, listRev, n) => {
    const covers = await Promise.all(Array.from({ length: 40 }, (_, i) => cover(n + i)));
    const answer = await (await send(epoch, listRev, writeBundle(covers))).json();
    return answer.covers?.filter(({ result }) => result === 'taken').length ?? 0;
  };
  const from = Date.now();
  let taken = 0;
  for (let n = 0; n < 440; n += 40) taken += await sendForty('1', n, n);
  check(`440 covers sent in ${Date.now() - from} ms`, taken === 440, taken);
  const { covers, room } = await list('1');
  check('all are in the list', covers.length === 440 && room.count === 440, room);
  const wanted = [uuid(439), uuid(3)];
  const fetched = await ask(
    'POST',
    '/api/sync/covers/fetch',
    about('1'),
    JSON.stringify({ uuids: wanted }),
  );
  const pictures = readBundle(new Uint8Array(await fetched.arrayBuffer()));
  const originals = [await cover(439), await cover(3)];
  const same = originals.every(
    ({ digest }, i) => pictures[i].digest === digest && pictures[i].uuid === wanted[i],
  );
  check(
    'covers read back the same',
    same && (await digestOf(pictures[0].bytes)) === originals[0].digest,
  );
  const damaged = writeBundle([await cover(900)]);
  damaged[damaged.length - 1] ^= 1;
  const bad = await send('1', 440, damaged);
  check('a damaged picture is refused', bad.status === 400, await bad.text());
  const clear = () =>
    ask('POST', '/api/sync/covers/clear', about('1', { 'X-Bookshelf-Op': 'operation-clear' }));
  check('all covers deleted', (await (await clear()).json()).epoch === 2);
  check('asked again: the same answer', (await (await clear()).json()).epoch === 2);
  check('a late request is refused', (await list('1')).error === 'old-epoch');
  const head = await (await ask('GET', '/api/sync/head', me)).json();
  check('head says so', head.covers === true && head.epoch === 2 && head.coversRev === 441, head);
  const none = await list('2');
  check('nothing is there', none.covers.length === 0 && none.room.bytes === 0, none.room);
  check('new ones can be sent', (await sendForty('2', 441, 0)) === 40);
  const twenty = await Promise.all(Array.from({ length: 21 }, (_, i) => cover(100 + i)));
  const last = await (await send('2', 481, writeBundle(twenty))).json();
  check('today no more covers can be sent', last.covers?.at(-1).result === 'limit', last);

  const gone = await ask('POST', '/api/auth/delete-account', {}, JSON.stringify({ accountId }));
  check('account deleted', gone.status === 200, await gone.text());
  check('signed out', (await ask('GET', '/api/sync/head', me)).status === 401);
  const next = await signIn();
  check('a new account afterwards', next !== accountId, next);
  const empty = await ask('GET', '/api/sync/head', { ...me, 'X-Bookshelf-Account': next });
  check('without a copy', (await empty.json()).number === 0);
  // The deleted library itself, asked directly in the Worker's runtime, is looked at in the tests.
  check('its library was emptied', !log.includes('could not be emptied'));
  if (/\[ERROR\]|ERROR/.test(log)) check('no errors in the log', false, log.match(/.*ERROR.*/g));
} catch (error) {
  failed++;
  console.log(String(error?.stack ?? error), log.slice(-2000));
}
stop();
process.exit(failed ? 1 : 0);
