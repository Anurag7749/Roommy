# Pilot Readiness & Operations Runbook

## 1. Local PostgreSQL Setup & First Migration

1. Copy env templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Set `DATABASE_URL` in `backend/.env` to match your PostgreSQL 18 credentials.
3. Run migration & optional synthetic seed:
   ```bash
   npx prisma migrate dev --schema backend/prisma/schema.prisma --name init
   npm run seed -w backend
   ```
4. Start backend and frontend:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
5. Verify health & readiness:
   - `GET http://localhost:3001/api/v1/health` → `200 { "status": "ok" }`
   - `GET http://localhost:3001/api/v1/health/ready` → `200 { "status": "ready", "database": "ok" }`

Or run the full stack via Docker Compose:
```bash
docker compose up --build
```

## 2. Scheduled Maintenance Job
Run periodically (e.g., hourly cron/worker) to expire pending connection requests, stale password resets, and expired sessions, and report stale public profiles:
```bash
npm run job:maintenance -w backend
```

## 3. Monitoring Signals (TRD §14)
- API 5xx rate & latency (correlate via `X-Request-Id`).
- Repeated auth failures / `RATE_LIMITED` spikes.
- `GET /api/v1/health/ready` DB connectivity failures.
- Moderation queue age & backlog (`OPEN` / `REVIEWING` reports).
- Stale profile count from `maintenance_cycle_completed` logs.

## 4. Backup & Restore
- Enable automated daily encrypted PostgreSQL backups and point-in-time recovery.
- Keep backup credentials separate from application runtime credentials.
- Perform a documented restore test into an isolated staging DB before pilot launch and periodically afterward.

## 5. Rollback Procedure
1. Roll back application deployment to the previous immutable image/tag.
2. Keep database migrations backward-compatible (expand/contract pattern) so rollback does not require destructive schema reverts.
3. Verify `/api/v1/health/ready` and run smoke tests (`register -> profile -> matches -> chat`).

## 6. India Compliance Checklist (TRD §17 — Engineering Only, Not Legal Advice)
- Obtain qualified legal review for DPDP Act, 2023 & DPDP Rules, 2025 (notice, consent, purpose limitation, minimisation, retention/deletion, breach response).
- Review CERT-In incident reporting and log-retention obligations.
- Enforce 18+ eligibility gate before public launch.
- Avoid collecting sensitive traits (religion, caste, health, political views) as routine matching inputs.

## 7. Go-Live Gates (TRD §19)
- [ ] All P0 functional & security requirements verified against live PostgreSQL.
- [ ] No unresolved critical/high security findings.
- [ ] Email/SMS verification provider integrated (`NOTIFICATION_PROVIDER` swapped from `log`).
- [ ] Redis-backed rate limiting enabled for multi-instance deployment.
- [ ] Admin MFA enforced & moderation staffing/escalation active.
- [ ] Privacy notice, consent, and retention/deletion policies approved.
- [ ] Backup restore test exercised and documented.
- [ ] Sign-off from Technical Lead, Security Reviewer, QA Lead, and Product Owner.

