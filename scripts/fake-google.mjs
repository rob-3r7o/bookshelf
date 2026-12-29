// A Google of our own for trying the sign-in on this computer: node scripts/fake-google.mjs <port>
// It signs in whoever `?as=<name>` last named (at first "ann"), without asking.
import { createServer } from 'node:http';
import process from 'node:process';
import { URL, URLSearchParams } from 'node:url';
import { randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const port = Number(process.argv[2] ?? 8790);
const issuer = `http://localhost:${port}`;
const { publicKey, privateKey } = await generateKeyPair('RS256');
const sent = new Map();
let person = 'ann';

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', issuer);
  const json = (value) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify(value));
  };
  if (url.searchParams.has('as')) {
    person = url.searchParams.get('as') ?? person;
    return json({ person });
  }
  if (url.pathname === '/keys')
    return json({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256' }] });
  if (url.pathname === '/authorize') {
    const code = randomUUID();
    sent.set(code, {
      nonce: url.searchParams.get('nonce'),
      aud: url.searchParams.get('client_id'),
      person,
    });
    const back = new URL(url.searchParams.get('redirect_uri') ?? issuer);
    back.search = new URLSearchParams({
      state: url.searchParams.get('state') ?? '',
      code,
    }).toString();
    response.writeHead(302, { Location: back.href });
    return response.end();
  }
  if (url.pathname === '/token') {
    let body = '';
    for await (const part of request) body += part;
    const code = new URLSearchParams(body).get('code') ?? '';
    const who = sent.get(code);
    sent.delete(code);
    if (!who) {
      response.statusCode = 400;
      return json({ error: 'invalid_grant' });
    }
    const token = await new SignJWT({
      nonce: who.nonce,
      email: `${who.person}@example.com`,
      email_verified: true,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer)
      .setAudience(who.aud)
      .setSubject(`google-${who.person}`)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    return json({ id_token: token });
  }
  response.statusCode = 404;
  response.end();
}).listen(port);
