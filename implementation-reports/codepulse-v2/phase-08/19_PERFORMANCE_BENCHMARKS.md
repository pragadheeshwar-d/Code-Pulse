# Phase 8 — Performance Benchmarks

- **Source Evidence**: `implementation-reports/codepulse-v2/phase-08/evidence/phase8-benchmark.log`
- **Process IDs**: Server A PID `10728`, Server B PID `20112`

## Measured Latency Results (ms)

| Path / Sample | Count | p50 (ms) | p95 (ms) | p99 (ms) |
|---|---:|---:|---:|---:|
| Direct Origin (`direct10`) | 10 | 0.69 | 1.21 | 1.21 |
| Gateway Proxy (`gateway10`) | 10 | 1.08 | 1.34 | 1.34 |
| Gateway Proxy (`gateway50`) | 50 | 0.91 | 1.57 | 1.99 |
| Gateway Proxy (`gateway100`) | 100 | 0.84 | 1.34 | 1.76 |
