// Tries the server part in Cloudflare's own runtime, with the Google of scripts/fake-google.mjs:
// node scripts/try-server.mjs. It starts and stops everything it needs, on ports 8790, 8798, 8799,
// and keeps its databases in build/try-server. Needs a build of the app in dist/.
/* global fetch, crypto */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import process from 'node:process';
import console from 'node:console';

const SITE = 'http://localhost:8798';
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
  await Promise.all([up('http://localhost:8790/keys'), up('http://localhost:8799'), up(SITE)]);
  await wait(1500);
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
  check('the newest three are kept', copies.map((c) => c.number).join() === '6,5,4', copies);
  const big = await ask('PUT', '/api/sync/copy', save(6), new Uint8Array(copy.length + 1));
  check('more than 5 MB is refused', big.status === 413, big.status);

  const gone = await ask('POST', '/api/auth/delete-account', {}, JSON.stringify({ accountId }));
  check('account deleted', gone.status === 200, await gone.text());
  check('signed out', (await ask('GET', '/api/sync/head', me)).status === 401);
  const next = await signIn();
  check('a new account afterwards', next !== accountId, next);
  const empty = await ask('GET', '/api/sync/head', { ...me, 'X-Bookshelf-Account': next });
  check('without a copy', (await empty.json()).number === 0);
  // The deleted library itself, asked directly in the Worker's runtime, is looked at in the tests.
  if (/\[ERROR\]|ERROR/.test(log)) check('no errors in the log', false, log.match(/.*ERROR.*/g));
} catch (error) {
  failed++;
  console.log(String(error?.stack ?? error), log.slice(-2000));
}
stop();
process.exit(failed ? 1 : 0);
