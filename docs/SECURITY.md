# ROOMMY — Security & Privacy Architecture

This document summarizes the security controls enforced in the ROOMMY codebase and honestly lists remaining limitations before public production launch.

## Implemented Controls

### Authentication & Session Security
- Passwords hashed with `bcryptjs` (`BCRYPT_ROUNDS=12`). Unknown-email logins execute a dummy bcrypt compare to reduce timing enumeration.
- Opaque server-side sessions generated with 32 bytes of CSPRNG entropy (`crypto.randomBytes(32)`), stored exclusively as SHA-256 hashes (`token_hash`) in PostgreSQL.
- Delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (when `NODE_ENV=production`) cookies (`rm_session`).
- Active session management: `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`, `POST /api/v1/auth/sessions/revoke-others`, and `POST /api/v1/auth/change-password` (revokes all other sessions + writes `AuditLog`). Never exposes `tokenHash` or raw tokens.
- Password recovery (`confirmRecovery`) atomically claims the reset token (`updateMany WHERE status='PENDING'`), revokes every active session, and disconnects open Socket.IO connections.
- Logout, password reset, password change, and account deletion disconnect active Socket.IO rooms/sockets immediately.

### API & Transport Security
- **Input validation**: Every route validates `body`, `params`, and `query` with Zod `.strict()` schemas.
- **SQL injection protection**: All database queries use Prisma parameterized statements (no string-concatenated SQL).
- **XSS & headers**: React JSX escapes output by default; Express API sets Helmet headers including `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`; production Nginx sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- **CSRF defense**: `csrfOriginGuard` rejects state-changing requests carrying a disallowed `Origin` header (`403`), paired with `SameSite=Lax` cookies and strict CORS allowlist.
- **Rate limiting**: Per-IP throttling on auth writes; per-user throttling on discovery, REST messaging, reports, and Socket.IO `message:send`.
- **Body limits & errors**: `express.json({ limit: '10kb' })`; unhandled errors return generic `500 INTERNAL_ERROR` envelopes without stack traces or SQL details; Pino logs redact `cookie`, `authorization`, `set-cookie`, passwords, tokens, emails, and phones.
- **File uploads**: No file upload endpoints exist yet. If profile photos are added later, enforce MIME sniffing, size caps, re-encoding, and isolated object storage.
- **RBAC**: `requireRole(['MODERATOR', 'ADMIN'])` protects moderation endpoints; `requireRole(['ADMIN'])` protects audit logs.

### Data Privacy & User Safety
- Discovery previews strip `email`, `phone`, `passwordHash`, and exact schedule timestamps.
- Private lifestyle traits (e.g., Smoking marked `private: true`) still score compatibility while redacting the category name from explanations.
- `scheduleVisibility` supports `SUMMARY`, `CONNECTIONS`, and `HIDDEN`, enforced server-side.
- Private chat enforces the full TRD §8 chain (authenticated member + active conversation + accepted connection + no block).
- Contact fields (`EMAIL`, `PHONE`) stay hidden unless each owner independently grants consent, with explicit revocation notices.
- `blockUser` transactionally revokes connections, closes conversations, withdraws contact consent, declines pending group invites, disconnects live sockets, and writes an audit log.
- `deleteMyAccount` anonymizes email/profile, scrambles `passwordHash`, deletes preferences/schedules/matches, revokes connections/chats/consents, exits groups, revokes sessions/resets, and disconnects sockets.

## Known Remaining Limitations (Before Public Launch)
1. **Email & SMS delivery**: `notifications.js` defaults to a safe log adapter. Real email verification, phone OTP, and password-reset link delivery require integrating a production provider.
2. **Distributed rate limiting & Socket.IO scaling**: Rate limits and Socket.IO rooms currently run in-memory on a single Node process. Wire the provisioned Redis 7 instance (`rate-limit-redis` + `@socket.io/redis-adapter`) before running multiple backend instances.
3. **Admin MFA**: Privileged `MODERATOR`/`ADMIN` accounts do not yet enforce TOTP/WebAuthn MFA.
4. **TLS & reverse-proxy deployment**: Local development runs over plain HTTP (`Secure` cookie flag disabled outside `NODE_ENV=production`). Production requires HTTPS termination and `TRUST_PROXY=true`.
5. **Legal & compliance sign-off**: Engineering controls align with DPDP principles, but formal legal review (DPDP Act 2023 / Rules 2025, CERT-In obligations, retention policies, and 18+ age verification) is required prior to public launch.
6. **File upload scanning**: Not applicable until file uploads are introduced.
7. **Automated browser E2E & CI Postgres tests**: Backend tests currently mock Prisma; adding a real Postgres service container and Playwright E2E suite in CI is recommended for staging readiness.
