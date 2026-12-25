# Roommate Matchmaking & Lifestyle Compatibility Platform

Peer-to-peer roommate discovery and lifestyle compatibility platform.

## Documents

- PRD: `Roommate_Matchmaking_PRD.pdf`
- TRD: `Roommate_Matchmaking_TRD.pdf`

## Tech stack (from TRD)

- Frontend: React + Vite + Tailwind CSS
- Backend: Node.js + Express
- Database: PostgreSQL + Prisma
- Realtime/cache: Redis + Socket.IO (planned in later stages)

## Stage status

- **Stage 1 — Foundation**: fixed & complete (auth routes at `/api/v1/auth/*`, password recovery confirm + session revocation, CORS credentials, correlation IDs, log redaction, Docker/CI workspace configs).
- **Stage 2 — Profiles**: fixed & complete (`GET/PUT/DELETE /api/v1/profile/me`, pause/resume discovery, `GET/PUT /api/v1/profile/preferences` including lifestyle, broad location, budget + expense assumptions, and move window, `GET/POST/PUT/DELETE /api/v1/schedules`).
- **Stage 3 — Matching**: complete (`Match` & `Block` models, deterministic weighted scoring engine `v1.0`, overnight/timezone schedule overlap, budget interval overlap, move window decay, missing/stale data & coverage reporting, `GET /api/v1/matches`, `GET /api/v1/matches/:id`, Discovery & Match Detail UI).
- **Stage 4 — Connections & Chat**: complete (`ConnectionRequest`, `Conversation`, `ConversationMember`, `Message`, `ContactShare` models; state machine with transactional acceptance & conversation creation; idempotency keys; separate per-field contact-sharing consent with revocation notice; Socket.IO realtime chat with session & room membership authorization; Connections & Chat UI).
- **Stage 5 — Groups, Safety & Admin**: complete (`Group`, `GroupMember`, `Report`, `ConsentRecord`, `AuditLog`, `VerificationRecord` models; `UserRole` RBAC; groups CRUD/invites/join/leave with `n(n-1)/2` pairwise scoring, lowest-pair & conflict highlights; `blocks` & `reports` with connection/chat/consent revocation on block; audited moderator queue & admin audit logs; Groups, Safety & Admin UI).
- **Stage 6 — Pilot Readiness**: baseline complete (`GET /api/v1/health/ready`, maintenance expiry job, provider-agnostic notification adapter, synthetic seed script, `docs/ADRs.md`, `docs/openapi.yaml`, `docs/PILOT_RUNBOOK.md`). Remaining external steps: live PostgreSQL credentials/migration, real email/SMS provider, Redis rate-limit store, legal/compliance sign-off, and staging E2E/load tests.

## API Endpoints Implemented

- `GET /api/v1/health`
- `GET /api/v1/health/ready`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/recovery`
- `POST /api/v1/auth/recovery/confirm`
- `GET /api/v1/auth/me`
- `GET /api/v1/profile/me`
- `PUT /api/v1/profile/me`
- `DELETE /api/v1/profile/me`
- `GET /api/v1/profile/preferences`
- `PUT /api/v1/profile/preferences`
- `GET /api/v1/schedules`
- `POST /api/v1/schedules`
- `PUT /api/v1/schedules/:id`
- `DELETE /api/v1/schedules/:id`
- `GET /api/v1/matches`
- `GET /api/v1/matches/:id`
- `GET /api/v1/connections`
- `POST /api/v1/connections`
- `POST /api/v1/connections/:id/accept`
- `POST /api/v1/connections/:id/decline`
- `POST /api/v1/connections/:id/revoke`
- `PUT /api/v1/connections/:id/contact-consent`
- `GET /api/v1/conversations`
- `GET /api/v1/conversations/:id/messages`
- `POST /api/v1/conversations/:id/messages`
- `GET /api/v1/groups`
- `POST /api/v1/groups`
- `GET /api/v1/groups/:id`
- `POST /api/v1/groups/:id/invites`
- `POST /api/v1/groups/:id/join`
- `POST /api/v1/groups/:id/leave`
- `GET /api/v1/blocks`
- `POST /api/v1/blocks`
- `DELETE /api/v1/blocks/:blockedId`
- `GET /api/v1/reports/mine`
- `POST /api/v1/reports`
- `GET /api/v1/admin/reports`
- `POST /api/v1/admin/reports/:id/action`
- `GET /api/v1/admin/audit-logs`

## Local development

### Install dependencies (workspace root)

```bash
npm ci
npx prisma generate --schema backend/prisma/schema.prisma
```

### Backend

```bash
cd backend
cp .env.example .env
npx prisma migrate dev
npm run dev
```

API base: `http://localhost:3001/api/v1`

### Frontend

```bash
cd frontend
cp .env.example .env
npm run dev
```

App: `http://localhost:5173`

### Tests & Build

```bash
npm test
npm run build
```

### Docker Compose (postgres + redis + backend + frontend)

```bash
docker compose up --build
```
