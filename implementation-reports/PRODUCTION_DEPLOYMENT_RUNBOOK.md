# CodePulse — Final Production Deployment Runbook (Single-Backend Architecture)

## 1. Architecture
- **Frontend**: Vercel (`React + TypeScript + Vite`)
- **Backend**: Single InstaBox Server (`Node.js + Express`)
- **Database**: Neon PostgreSQL (`DB_DIALECT=postgres`)

Request flow: `Vercel Frontend -> InstaBox Backend -> Neon PostgreSQL`

## 2. Environment Configuration

### Vercel Frontend
- `VITE_API_BASE_URL=https://<instabox-backend-origin>`

### InstaBox Backend (`.env`)
- `NODE_ENV=production`
- `PORT=5000`
- `DB_DIALECT=postgres`
- `DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require`
- `BETTER_AUTH_SECRET=<32+ char secret>`
- `BETTER_AUTH_URL=https://<instabox-backend-origin>`
- `FRONTEND_URL=https://<vercel-frontend-origin>`
- `BACKEND_URL=https://<instabox-backend-origin>`
- `CORS_ORIGIN=https://<vercel-frontend-origin>`
- `ENABLE_AUTO_SYNC=false`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Authorized Redirect URI: `https://<instabox-backend-origin>/api/auth/callback/google`)

## 3. Build & Startup Commands

### Frontend (Vercel)
```bash
cd frontend && npm install && npm run build
```

### Backend (InstaBox)
```bash
cd backend && npm install && npm run build && npm start
```
Migrations (`001`–`009`) and expired sync-job recovery run automatically on backend startup.

## 4. Health Verification
```bash
curl -s https://<instabox-backend-origin>/health
curl -s https://<instabox-backend-origin>/health/ready
curl -s https://<instabox-backend-origin>/health/database
```
