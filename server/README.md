# The server part: signing in

The app works without any of this. Two pieces, both on Cloudflare:

- `functions/api/[[path]].ts` (Pages Function): everything under `/api/`. The code is `server/api.ts`.
- `sync-worker/` (a Worker without a public address): the Durable Object `Directory`, which keeps sign-in attempts, accounts and sessions.

What is kept about a person: Google's number for the account, and a random number of ours. No name and no email address, except for the two minutes in which a sign-in waits for its code. Google's tokens are thrown away.

Settings of the Pages project (Production only): the secrets `GOOGLE_CLIENT_SECRET` and `ALLOWED_EMAILS` (separated by commas; only these may sign in while `SIGN_IN` is not `everyone`). Everything else is in `wrangler.jsonc`.
