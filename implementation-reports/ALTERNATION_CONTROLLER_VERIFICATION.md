# AlternationController Verification — CodePulse

- **Status**: `PARTIAL`
- **Implemented**: `AlternationController` (`backend/src/replication/alternation-controller.ts`) is initialized in `backend/src/server.ts` with `activePrimary`, `epoch`, and `allowAutomaticFailover`.
- **Blocked / Manual**: External InstaBox machine wake-up, stop, and cooldown APIs for `codepulse` (Server A) and `codepulse1` (Server B) are **not available**. Unattended automatic wake-up of a suspended standby server cannot be implemented without a supported InstaBox lifecycle API or external orchestrator.
