# CodePulse AtCoder Verifier Service

Independent Node.js microservice responsible strictly for verifying AtCoder profile ownership via the public `Affiliation` field on `https://atcoder.jp/users/{username}` and returning HMAC-SHA256 signed verification results to Cloudflare Workers.

## Endpoints

- `GET /health` — Service health & version.
- `POST /internal/atcoder/verify` — Authenticated & replay-protected verification endpoint.

## Local Development

```bash
cd services/atcoder-verifier
npm install
npm run dev
```

## Tests

```bash
cd services/atcoder-verifier
npm test
```
