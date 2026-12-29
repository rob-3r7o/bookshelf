# The server part: signing in

The app works without any of this. Two pieces, both on Cloudflare:

- `functions/api/[[path]].ts` (Pages Function): everything under `/api/`. The code is `server/api.ts`.
- `sync-worker/` (a Worker without a public address): the Durable Objects `Directory` (sign-in attempts, accounts, sessions) and `Library` (one for each account: whole copies of its library, which the server never looks into).

What is kept about a person: Google's number for the account, and a random number of ours. No name. The email address is only there while a sign-in waits for its code, sealed with a key that the database does not have; Cloudflare's recovery copies can hold that sealed form for up to 30 days. Google's tokens are thrown away.

Settings of the Pages project (Production only): the secret `GOOGLE_CLIENT_SECRET`. Everything else is in `wrangler.jsonc`. To let no new accounts in: `SIGN_IN` to `closed` there; who has an account still gets in.

To try it all in Cloudflare's runtime on this computer: `npm run build && node scripts/try-server.mjs`.
