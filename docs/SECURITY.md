# ROOMMY — Security & Privacy Architecture

This document summarizes the security, privacy, camera, verification, and deletion controls enforced in the ROOMMY codebase and honestly lists remaining limitations before public production launch.

## Implemented Controls

### Authentication, Email Uniqueness & Session Security
- Every email is normalized (`trim().toLowerCase()`) before validation/lookup and protected by both Prisma `@unique` and a PostgreSQL `LOWER(BTRIM("email"))` unique index (`User_email_lower_key`).
- Registration requires explicit `18+`, **Terms and Conditions**, and **Privacy Policy** consent (stored with `noticeVersion` `2026-12-v2` and timestamp).
- Email verification uses short-lived, single-use, SHA-256-hashed CSPRNG tokens (`EmailVerification`) with truthful delivery status tracking (`PENDING`, `SENT`, `FAILED`, `NOT_CONFIGURED`) and strict SMTP `accepted`/`rejected`/`pending` validation; **no session or cookie is issued before email verification completes**.
- Password recovery uses 256-bit CSPRNG tokens stored solely as SHA-256 hashes (`PasswordReset.tokenHash`), verified with `crypto.timingSafeEqual`, exact 60-minute expiry, fail-closed atomic single-use `updateMany`, unsent-token revocation on delivery failure, dedicated rate limiting (`PASSWORD_RECOVERY_LIMIT` / `PASSWORD_RECOVERY_CONFIRM_LIMIT`), full session/socket revocation, and `PASSWORD_RESET_COMPLETED` audit logging.
- Google Identity Services (`OAuthAccount`) separates **Google Sign Up** and **Google Login**. ID tokens are verified strictly server-side (`signature`, `issuer`, `audience`, `exp`, `sub`, `email_verified === true`, single-use `HttpOnly` nonce cookie, and replay cache). Google Login never creates accounts or auto-links by email; explicit authenticated linking lives in `/safety`.
- Google-only accounts store `passwordHash: null` and cannot authenticate with empty/arbitrary passwords.
- Passwords hashed with `bcryptjs` (`BCRYPT_ROUNDS=12`). Unknown-email logins execute a dummy bcrypt compare to reduce timing enumeration.
- Opaque server-side sessions (`rm_session`) generated with 32 bytes of CSPRNG entropy, stored exclusively as SHA-256 hashes in PostgreSQL, delivered as `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies.
- Active session management: `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`, `POST /api/v1/auth/sessions/revoke-others`, `POST /api/v1/auth/sessions/revoke-all` (logs out all devices & disconnects sockets), and `POST /api/v1/auth/change-password` (revokes other sessions + writes `AuditLog`).
- Account-status enforcement: `requireAuth` and Socket.IO `authenticateSocket` both reject any status outside `ACTIVE`/`PAUSED` (`ACCOUNT_INACTIVE`), and `GET /api/v1/schedules/compare/:peerId` enforces completed onboarding on both caller and peer.

### Onboarding & Profile Privacy
- New email/password and Google accounts start with `visibility: 'HIDDEN'`, `showAvatar: false`, and `onboardingCompletedAt: null`.
- Incomplete accounts are restricted from discovery, matching, connections, messaging, groups, and chat sockets (`403`) until all required onboarding fields pass server-side validation (`POST /api/v1/profile/onboarding/complete`).
- Google profile pictures are never published automatically; users opt in via `showAvatar`.
- `scheduleVisibility` supports `SUMMARY`, `CONNECTIONS`, and `HIDDEN`, enforced server-side.
- Private lifestyle traits (e.g., Smoking marked `private: true`) still score compatibility while redacting the category name from explanations.

### Camera Processing & Private Photo Storage
- Camera access is **never** activated without explicit user permission and clear explanation.
- Profile photos are validated by actual image content (`sharp`, JPEG/PNG/WebP only), bounded by byte size (`MAX_PHOTO_BYTES`, default 5 MB) and dimensions (`200×200` to `4096×4096`), auto-oriented, resized, and re-encoded to **WebP** with **all EXIF, GPS, XMP, and IPTC metadata stripped**.
- Stored outside public web roots under random 48-hex filenames (`<random>.webp`) with strict path-traversal guards.
- Served exclusively through authenticated `GET /api/v1/profile/photo/file/:key` with short-lived HMAC-SHA256 signed URLs (`PHOTO_URL_TTL_SECONDS`, default 300s) and owner/visibility/block authorization checks.
- Users can replace or delete their photo, toggle `showAvatar`, or revoke camera permission anytime via browser settings (documented inside `/safety`).
- **No raw camera video or facial biometric templates are ever stored.**

### Verification Records, Liveness Challenge & Retention Policy
- `VerificationRecord` stores only minimal metadata: `userId`, `type` (method), `status`, `createdAt`, `checkedAt`, `completedAt`, `providerRef` (admin-only, never returned to owners or publicly), and `expiresAt`.
- Experimental blink & nod challenges run MediaPipe Face Landmarker locally in the browser. Server enforces consent, random sequence (`BLINK->NOD` or `NOD->BLINK`), hashed CSPRNG nonce, short TTL (120s), retry limit (3), rate limiting, multi-frame timing checks, and single-use replay rejection. Client-supplied `verified: true` flags are rejected (`400`).
- **No public `"100% genuine"`, `"verified real person"`, or `"fake person"` badge is ever shown.**
- **Retention**: expired `LivenessChallenge` records are pruned after `LIVENESS_RETENTION_DAYS` (default `30` days) by `backend/src/jobs/maintenance.js`. All verification records, liveness challenges, and stored photos are deleted immediately on account deletion.

### Admin RBAC & Audit Logs
- `requireRole(['MODERATOR', 'ADMIN'])` protects moderation queues (`GET /api/v1/admin/reports`, `POST /api/v1/admin/reports/:id/action`).
- `requireRole(['ADMIN'])` strictly protects `GET /api/v1/admin/audit-logs`, `GET /api/v1/admin/verification-records`, `GET /api/v1/admin/email/diagnostics`, and rate-limited `POST /api/v1/admin/email/test` (never exposing SMTP credentials or full recipient emails).
- Sensitive admin actions are audited: `ADMIN_REPORTS_VIEWED`, `REPORT_*`, `ADMIN_AUDIT_LOGS_VIEWED`, `ADMIN_VERIFICATION_RECORDS_VIEWED`, `ADMIN_EMAIL_DIAGNOSTICS_VIEWED`, and `ADMIN_EMAIL_TEST_SENT`.

### Account Deletion Lifecycle
`DELETE /api/v1/profile/me` transactionally:
- Anonymizes email (`deleted-<id>@deleted.local`, freeing the original email for future re-registration without retaining personal data) and sets `status: 'DELETED'`.
- Clears display name, bio, occupation, current city, `avatarUrl`, `showAvatar: false`, `visibility: 'HIDDEN'`, and `onboardingCompletedAt`.
- Deletes lifestyle/location/budget preferences, schedules, matches, `OAuthAccount` links, `VerificationRecord` rows, `LivenessChallenge` rows, and `ConsentRecord` rows.
- Revokes connections, closes conversations, withdraws contact consent, exits groups, revokes sessions/resets/email verifications, disconnects active Socket.IO rooms/sockets, deletes the private photo file from disk, and records an anonymized `ACCOUNT_DELETED` audit event.

### API & Transport Security
- Zod `.strict()` validation on every route; parameterized Prisma queries (no concatenated SQL).
- Helmet CSP (`default-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `csrfOriginGuard`, strict CORS allowlist, per-IP and per-user rate limiters, `10kb` JSON body limit (dedicated `6mb` raw limit solely on `/profile/photo`), and Pino PII redaction.

## Known Remaining Limitations (Before Public Launch)
1. **Production email & SMS delivery**: Real SMTP delivery is implemented via `nodemailer` (`NOTIFICATION_PROVIDER=smtp`; default `log` mode truthfully reports `NOT_CONFIGURED`). Before public launch, configure a verified sending domain with SPF/DKIM/DMARC (avoiding `@gmail.com` senders and `http://localhost` links for institutional deliverability) and integrate a production SMS adapter.
2. **Distributed rate limiting, replay cache & Socket.IO scaling**: Currently in-memory on a single Node process. Wire the provisioned Redis 7 instance before running multiple backend instances.
3. **Production-grade liveness / KYC**: Browser-side blink/nod landmark detection is experimental and cannot defend against sophisticated spoofing/virtual cameras. Integrate a reputable server-verified anti-spoofing/liveness provider before displaying any identity-verification badges.
4. **Object storage backend**: Local private disk storage works for single-node dev/staging; plug in S3/R2/GCS with server-side encryption for multi-node production.
5. **Admin MFA**: Privileged `MODERATOR`/`ADMIN` accounts do not yet enforce TOTP/WebAuthn MFA.
6. **TLS & reverse-proxy deployment**: Local dev runs over HTTP (`Secure` cookie flag disabled outside `NODE_ENV=production`). Production requires HTTPS termination and `TRUST_PROXY=true`.
7. **Legal & compliance sign-off**: Formal legal review (DPDP Act 2023 / Rules 2025, CERT-In obligations, retention schedule, and 18+ age verification) is required prior to public launch.
8. **Hardware & browser E2E testing**: Real mobile camera testing (iOS Safari / Android Chrome with physical hardware and glasses) and CI Postgres/Playwright E2E tests are recommended before launch.
