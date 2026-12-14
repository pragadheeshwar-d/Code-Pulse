# InstaBox Integration Preflight

Audit date: 2026-12-12.

Known machine identifiers supplied by the user:

| Role | Machine ID | Inspection |
|---|---|---|
| Primary | `m_agre7msxrcxknqzzduw3xatolm` | Not authenticated in active shell |
| Secondary | `m_agrggxims3std4aztn4zclmmly` | Not authenticated in active shell |

The prior read-only lookup attempt failed with `get: missing sandbox ID or
name` because the active execution environment did not contain the expected
API-key variables. No keys were printed, searched for, or requested. No machine
was started, resumed, stopped, suspended, restarted, modified, or transferred.

Required later, with credentials already available in the approved terminal:

- verify each machine identity and account separation;
- read current state, resources, storage, runtime limits, and ports;
- verify API scopes;
- keep lifecycle adapters disabled by default.
