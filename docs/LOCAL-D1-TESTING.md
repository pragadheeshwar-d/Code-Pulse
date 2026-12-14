# Local D1 Testing

Local testing uses Wrangler's local D1 runtime and the isolated
`wrangler.local.jsonc` configuration. It must not use the production-looking
binding in `wrangler.jsonc`.

Recommended commands:

```text
npx wrangler d1 migrations apply codepulse-local --local --config wrangler.local.jsonc
npx wrangler d1 execute codepulse-local --local --config wrangler.local.jsonc --command "SELECT name FROM sqlite_master ORDER BY name"
npx wrangler dev --local --config wrangler.local.jsonc
npm run test:d1:local
```

`npm run test:d1:local` applies a local-only replication/ownership smoke schema
and verifies the tables through Wrangler. This validates local D1 schema
execution and constraints, but it does not replace Worker request integration
tests or production runtime validation.
