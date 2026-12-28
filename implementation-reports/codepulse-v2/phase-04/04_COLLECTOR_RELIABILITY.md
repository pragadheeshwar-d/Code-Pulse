# 04 — Collector Reliability, Retry & Circuit Breakers

- **F-013 Retry, Timeout & Backoff** (`backend/src/collectors/base.collector.ts`):
  - `fetchWithTimeout` and `fetchWithRetry` honor `getSyncPolicyConfig()` (`SYNC_PLATFORM_TIMEOUT_MS=30000`, `SYNC_PLATFORM_MAX_ATTEMPTS=3`, `SYNC_RETRY_BASE_DELAY_MS=1000`, `SYNC_RETRY_MAX_DELAY_MS=30000`), exponential backoff with jitter, and `Retry-After` headers.
  - `classifyCollectorError` classifies errors into `CollectorOutcome` (`ACCOUNT_NOT_FOUND`, `ACCOUNT_RESTRICTED`, `RATE_LIMITED`, `TIMEOUT`, `UPSTREAM_UNAVAILABLE`, `INVALID_RESPONSE`, `PERMANENT_FAILURE`) and prevents retrying permanent 4xx failures.
  - Updated `LeetCodeCollector`, `CodeChefCollector`, and `GeeksforGeeksCollector` to use `fetchWithRetry`.
- **F-015 Bounded LeetCode Cache** (`backend/src/collectors/leetcode.collector.ts`):
  - Replaced unbounded `questionMetaCache` with a bounded LRU + 24-hour TTL cache (max 2,000 entries).
- **Per-Platform Circuit Breaker** (`backend/src/collectors/circuit-breaker.ts`):
  - Implemented `PlatformCircuitBreaker` (`closed` / `open` / `half_open`) with shared PostgreSQL `platform_circuit_breakers` persistence on state transitions and `Retry-After` propagation across servers.
