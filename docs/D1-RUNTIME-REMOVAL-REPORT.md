# D1 Runtime Removal Report

For InstaBox, the normal API runtime uses the Express backend and its SQLite
database adapter. It does not require a D1 binding or Wrangler.

The `worker/` tree remains for the separate Cloudflare Worker target. It is not
loaded by `backend/src/server.ts` and must not be included as an InstaBox
runtime dependency. Full repository-wide D1 removal is out of scope because it
would remove the supported Cloudflare Worker target; InstaBox runtime D1
dependency removal is complete at the process-entrypoint level.
