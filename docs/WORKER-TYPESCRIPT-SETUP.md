# Worker TypeScript Setup

The Worker is checked independently from the frontend and backend using
`worker/tsconfig.json`. It uses the repository's existing
`@cloudflare/workers-types` package and keeps strict checking enabled.

Commands:

```text
npm run typecheck:worker
npm run build:backend
npm --prefix backend test
```

The Worker configuration is intentionally separate from `wrangler.jsonc` so
local validation cannot select the configured production D1 database. The
local Wrangler configuration is `wrangler.local.jsonc`.

Known limitation: Worker type checking currently reports pre-existing errors in
Worker route result unions and missing global declarations when invoked without
Wrangler's type environment. Those errors must be corrected or isolated before
Worker migration batches can be marked complete.
