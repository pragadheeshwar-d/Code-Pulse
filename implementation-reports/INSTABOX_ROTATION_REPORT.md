# InstaBox Rotation Report — CodePulse

- **Server A**: `codepulse` | **Server B**: `codepulse1`
- **Status**: `PARTIAL` (Controlled Manual / Semi-Automatic Rotation Ready; Unattended Wake-Up `BLOCKED` on missing InstaBox API).
- **Verified**: Once Server B is started manually, `PrimaryDiscoveryManager` (`/health/ready`), `acquirePostgresOwnership` / `transferPostgresOwnership`, and `writeAdmissionMiddleware` safely promote Server B and fence Server A.
