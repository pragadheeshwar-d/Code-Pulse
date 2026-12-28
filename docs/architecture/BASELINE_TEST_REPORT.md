# Stage 1 — Baseline Test Report

Recorded prior to Two-Server Cool-Down Alternation implementation:
- **Backend Regression Suite**: `30/30` test files, `148/148` tests **PASS** twice consecutively (44.89s on Run #2).
- **AtCoder Verifier**: `4/4` test files, `16/16` tests **PASS** (1.01s).
- **Backend TypeScript (`tsc -p backend/tsconfig.json`)**: **PASS** (0 errors).
- **Frontend Typecheck & Vite Build (`tsc --noEmit && vite build`)**: **PASS** (2,322 modules, 6.02s).
- **Gateway Worker**: Previously unexercised in CI (had `RETIRED.md` marker).
