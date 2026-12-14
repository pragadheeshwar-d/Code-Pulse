# Worker Mutation Migration Readiness

| Service | Trusted context available | Fencing verified at commit | Status |
|---|---|---|---|
| Authentication | No route integration | No | BLOCKED |
| Profile/settings | No route integration | No | BLOCKED |
| Synchronization | No job integration | No | BLOCKED |
| Institutional | No service integration | No | BLOCKED |
| Enrollment | No service integration | No | BLOCKED |
| Professor/assignments | No service integration | No | BLOCKED |
| Goals | No service integration | No | BLOCKED |
| Practice | No service integration | No | BLOCKED |
| Leaderboard | No job integration | No | BLOCKED |
| Platform | No route integration | No | BLOCKED |
| Verification | No service integration | No | BLOCKED |
| Scheduled jobs | No trusted controller injection | No | BLOCKED |

The provider foundation is implemented, but context availability alone is not a
readiness criterion. No service is marked ready while the D1 authority/write
race remains unresolved and direct writes remain.
