# Architecture Decision Records (ADRs)

Baseline decisions per TRD §18. Validate open legal/vendor/hosting items before production launch.

## ADR-001: Modular Monolith vs Microservices
- **Status**: Accepted (MVP)
- **Decision**: Modular monolith (`backend/src/modules/*`) backed by a single PostgreSQL database via Prisma.
- **Rationale**: Simplifies local development, atomic transactions (connection accept + conversation create, block cascade, delete account), and operational overhead for MVP. Extract services only when measured scaling bottlenecks justify it.

## ADR-002: Session Cookies vs JWT and Refresh Lifecycle
- **Status**: Accepted (MVP — review before production)
- **Decision**: Opaque server-side sessions stored as SHA-256 hashes in PostgreSQL, delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies (`rm_session`).
- **Rationale**: Enables instant server-side revocation on logout, password reset, account deletion, and Socket.IO handshake checks without JWT reuse/rotation complexity.

## ADR-003: Scoring, Missing-Data & Freshness Policy
- **Status**: Implemented (`v1.0` — validate weights with pilot users)
- **Decision**: Deterministic weighted model: Lifestyle `35%`, Schedule `25%`, Location `15%`, Budget `15%`, Move timeline `10%`. Missing categories return `null` (`UNKNOWN`) and are excluded via unknown-category renormalisation with explicit `coverage` % displayed. Profiles older than `90` days are flagged `isStale: true` with a `0.7` freshness factor.
- **Rationale**: Ensures missing or stale data is never treated as perfect alignment (BR-04, PRD-AC-05).

## ADR-004: Schedule Representation, Timezone & DST
- **Status**: Accepted
- **Decision**: Store timestamps in UTC plus declared IANA timezone (`Asia/Kolkata` default) and `dayPattern`. Normalize intervals onto a weekly UTC timeline `[0, 10080)` minutes, splitting overnight/week-boundary blocks before computing overlap.
- **Rationale**: Prevents timezone and overnight calculation bugs (TR-008).

## ADR-005: Verification Provider & Retention
- **Status**: Open (legal/vendor review required)
- **Decision**: Store only `providerRef`, `type`, `status`, `checkedAt`, and `expiresAt` in `verification_records` (separate from public profiles). Never retain raw identity documents.

## ADR-006: Messaging Retention & Moderation Access
- **Status**: Open (policy/legal review required)
- **Decision**: Messages default to `VISIBLE`; moderators act only via audited, case-bound report endpoints (`POST /api/v1/admin/reports/:id/action`) and can set `FLAGGED`/`REMOVED`.

## ADR-007: Hosting Region, RPO/RTO & Monitoring
- **Status**: Open (deployment decision)
- **Decision**: Target an India-region managed Postgres + app host once pilot traffic is finalized. Structured Pino JSON logs with secret/PII redaction and `X-Request-Id` correlation IDs are already enabled.

