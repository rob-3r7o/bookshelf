# The server part: signing in, and the library online

The app works without any of this. Two pieces, both on Cloudflare:

- `functions/api/[[path]].ts` (Pages Function): everything under `/api/`. The code is `server/api.ts`.
- `sync-worker/` (a Worker without a public address): the Durable Objects `Directory` (sign-in attempts, accounts, sessions) and `Library` (one for each account: whole copies of its library, which the server never looks into, and the covers).

What is kept about a person: Google's number for the account, and a random number of ours. No name. The email address is only there while a sign-in waits for its code, sealed with a key that the database does not have; Cloudflare's recovery copies can hold that sealed form for up to 30 days. Google's tokens are thrown away.

What is kept of a library:

- **Copies**: the newest three and the last one of each of the last seven days, together at most 12 MB; the oldest go first, the newest always stays.
- **Covers**, for who switched that on: the picture exactly as it is on the device, own photos with whatever the camera wrote into them; beside it only the book's random number, the size and a checksum. Not encrypted against us or Cloudflare. At most 2,000 covers and 60 MB for an account, 1 MB for a picture. Only the first 40 accounts ever made can have covers online (`MAX_COVER_ACCOUNTS`): more would not fit into the free plan.
- A cover stays, also when its book is deleted, until the reader deletes the covers online or the account. Then all of them are gone at once, for every device, and nothing that is still on its way brings one back. Cloudflare's recovery copies can hold all of this for up to 30 days more.

**Never go back to a Worker from before the covers.** It would delete an account and leave its covers behind, where nobody finds them any more. This version is therefore online before any app can send a cover; should a newer one be wrong, this is the oldest to go back to.

All limits, and what they add up to beside the free plan, are in `sync-protocol.ts` and `tests/server/limits.test.ts`.

Settings of the Pages project (Production only): the secret `GOOGLE_CLIENT_SECRET`. Everything else is in `wrangler.jsonc`. To let no new accounts in: `SIGN_IN` to `closed` there; who has an account still gets in.

To try it all in Cloudflare's runtime on this computer: `npm run build && node scripts/try-server.mjs`.
