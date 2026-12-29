# The server part: signing in

The app works without any of this. Two pieces, both on Cloudflare:

- `functions/api/[[path]].ts` (Pages Function): everything under `/api/`. The code is `server/api.ts`.
- `sync-worker/` (a Worker without a public address): the Durable Object `Directory`, which keeps sign-in attempts, accounts and sessions.

What is kept about a person: Google's number for the account, and a random number of ours. No name. The email address is only there while a sign-in waits for its code, sealed with a key that the database does not have. Google's tokens are thrown away.

Settings of the Pages project (Production only): the secret `GOOGLE_CLIENT_SECRET`. Everything else is in `wrangler.jsonc`. To close the sign-in for strangers in an emergency: `SIGN_IN` to `listed` there, and the secret `ALLOWED_EMAILS` (separated by commas).
