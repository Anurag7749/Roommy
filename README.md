# ROOMMY — Roommate Matchmaking & Lifestyle Compatibility Platform

Peer-to-peer roommate discovery and lifestyle compatibility platform. Built around **lifestyle, daily schedule, budget, locality, and move-in timeline compatibility**—with no property listings, no brokerage framing, and strict privacy-by-default controls.

## Tech Stack

- **Frontend**: React 18, Vite 5, Tailwind CSS 3.4, MediaPipe Face Landmarker (`@mediapipe/tasks-vision` `^1.5.0`, lazily loaded with self-hosted WASM & model assets)
- **Backend**: Node.js, Express 4, Zod validation, Helmet, Pino structured logging, `sharp`, `google-auth-library`
- **Database**: PostgreSQL 16 + Prisma 6 (6 versioned migrations)
- **Realtime**: Socket.IO 4 (Redis 7 provisioned for future horizontal scaling)
- **Testing**: Vitest 2 + Supertest (`20` test files, `160` unit/route tests)

---

## Features

1. **Email Uniqueness, Registration & Auth Security (Stage 1)**
   - Normalized emails (`trim().toLowerCase()`) guarded by Prisma `@unique` and a PostgreSQL `LOWER(BTRIM("email"))` unique index (`User_email_lower_key`).
   - Mandatory **18+**, **Terms and Conditions**, and **Privacy Policy** consent stored with `noticeVersion` (`2026-12-v2`) and timestamps.
   - Short-lived, single-use, SHA-256-hashed email verification tokens (`EmailVerification`); no authenticated session/cookie is created before email verification completes.
   - Rate-limited resend endpoint (`POST /api/v1/auth/verify-email/resend`) with non-enumerating responses and per-account cooldown.
   - Password recovery (`POST /api/v1/auth/recovery` + `/confirm`), session listing/revocation, password change, and safe account anonymization freeing deleted emails for future re-registration.
2. **Google Sign Up & Google Login (Stage 2)**
   - Distinct **Sign up with Google** and **Log in with Google** flows via Google Identity Services (`OAuthAccount`).
   - Backend verifies token signature, issuer, audience (`GOOGLE_CLIENT_ID`), expiration, stable `sub`, normalized email, `email_verified === true`, single-use `HttpOnly` nonce cookie (`rm_oauth_nonce`), and replay protection.
   - Google Login **never** creates accounts or auto-links password accounts by email.
   - Explicit authenticated linking/disconnecting in **Safety & Trust Centre → Account Security** (lockout protection blocks disconnecting Google if the account has no password).
   - Handles missing Google display name gracefully by requiring manual entry in Onboarding Step 1.
3. **Mandatory Profile Completion & Onboarding (Stage 3)**
   - New email/password and Google accounts default to `visibility: 'HIDDEN'`, `showAvatar: false`, and `onboardingCompletedAt: null`.
   - Incomplete accounts are restricted from discovery, matching, connections, messaging, groups, and chat sockets (`403`) until all required fields (display name, 18+ consent, location, budget, move-in date, cleanliness, food habits, smoking, drinking, sleep/daily schedule) pass backend validation via `POST /api/v1/profile/onboarding/complete`.
   - Google profile pictures stay private unless the user opts in (`showAvatar: true`).
4. **Live Camera Profile Photo Capture (Stage 4)**
   - Uses `navigator.mediaDevices.getUserMedia` (prefers front-facing camera on mobile, graceful desktop fallback).
   - Explains why camera permission is requested before opening the camera; never uploads before explicit **Confirm photo**; stops all tracks on close/confirm/unmount/`pagehide`.
   - Backend validates actual image bytes via `sharp` (JPEG/PNG/WebP only), enforces size (`5 MB`) and dimension (`200×200`–`4096×4096`) limits, re-encodes to WebP stripping **all EXIF/GPS/XMP/IPTC metadata**, stores privately under random 48-hex filenames, and serves exclusively via authenticated HMAC-SHA256 short-lived signed URLs (`300s` TTL).
5. **Experimental Blink & Head Nod Camera Challenge (Stage 5)**
   - Integrated directly into `CameraPhotoCapture` using MediaPipe Face Landmarker (`@mediapipe/tasks-vision` `^1.5.0`) **locally in browser memory** with **self-hosted WASM and model assets** under `frontend/public/mediapipe/` (no external CDN dependency; zero raw video or biometric templates stored).
   - Strict initialization order: acquires camera stream → attaches `<video>` and waits for metadata & decodable frame → verifies local asset availability (rejecting SPA `text/html` fallbacks) → initializes or reuses a singleton detector (25s timeout, GPU→CPU fallback, strictly monotonic timestamps) → enables the challenge only when ready.
   - Includes a working **Retry** button that reuses healthy resources and reinitializes failed ones, plus distinct user-facing errors (`PERMISSION_DENIED`, `CAMERA_UNAVAILABLE`, `CAMERA_IN_USE`, `MODEL_MISSING`, `WASM_LOAD_FAILED`, `INIT_TIMEOUT`, `UNSUPPORTED_BROWSER`, `DETECTOR_INIT_FAILED`) and real-time framing/lighting guidance.
   - Uses multi-frame blink detection (eye blendshapes with EAR fallback) and calibrated pitch-based head-nod tracking across randomized server-issued order (`BLINK -> NOD` or `NOD -> BLINK`), hashed CSPRNG nonce, 120s expiry, retry limit (`3`), and rate limits; rejects client-supplied `verified: true` flags and replay attempts.
   - **Limitations:** Experimental UX check only—does **not** guarantee identity or defend against sophisticated spoofing/virtual cameras. No public `"100% genuine"` / `"verified real person"` badge is ever displayed.
6. **Photo Privacy, Verification Records & Account Controls (Stage 6)**
   - `VerificationRecord` stores minimal metadata only (`userId`, `type`, `status`, `createdAt`, `checkedAt`, `completedAt`, `expiresAt`, admin-only `providerRef`).
   - Strictly restricted to account owner (omits `providerRef`) and `ADMIN` (`GET /api/v1/admin/verification-records`, audited via `ADMIN_VERIFICATION_RECORDS_VIEWED`).
   - Complete account deletion wipes preferences, schedules, matches, `OAuthAccount` links, `VerificationRecord`s, `LivenessChallenge`s, `ConsentRecord`s, private photo files, revokes sessions/tokens, closes chats, and logs an anonymized `ACCOUNT_DELETED` event.
7. **Core Matchmaking & Safety Features**
   - Configurable weighted matching (`35/25/15/15/10`), explainable results with private-trait redaction, weekly schedule CRUD & visibility-gated compatibility comparison, mutual-consent connections & Socket.IO chat (with unread counts & read receipts), groups with conflict-aware pairwise scoring, block/report workflows, moderator queue, and audited admin tools.

---

## Authentication Flows

| Flow | Endpoint | Notes |
| --- | --- | --- |
| Email register | `POST /api/v1/auth/register` | Requires `18+`, Terms, Privacy; sends verification token; **no session issued**. |
| Verify email | `POST /api/v1/auth/verify-email` | Single-use SHA-256-hashed token; unlocks login. |
| Resend verification | `POST /api/v1/auth/verify-email/resend` | Non-enumerating `200`, 60s cooldown, strict rate limit (`5`/15m). |
| Email login | `POST /api/v1/auth/login` | Checks password first; blocks unverified (`403`) & deleted (`401`). |
| OAuth nonce | `GET /api/v1/auth/google/nonce` | Sets HttpOnly `rm_oauth_nonce` cookie (10m TTL). |
| Google Sign Up | `POST /api/v1/auth/google/signup` | Requires consents; rejects existing Google `sub` or email (`409`). |
| Google Login | `POST /api/v1/auth/google/login` | Linked Google `sub` only; unlinked returns `404` (`Please sign up first.`). |
| Link / Unlink Google | `GET /oauth`, `POST/DELETE /google/link` | Explicit authenticated linking; lockout-protected unlink. |
| Sessions | `GET /sessions`, `DELETE /sessions/:id`, `POST /sessions/revoke-others` | Owner-only revocation; never returns `tokenHash`. |
| Password recovery | `POST /recovery`, `POST /recovery/confirm` | Single-use reset token; revokes all active sessions. |
| Password change | `POST /api/v1/auth/change-password` | Revokes other sessions; writes `PASSWORD_CHANGED` audit log. |
| Owner verification | `GET /api/v1/auth/verification` | Minimal metadata only (`providerRef` omitted). |

### Profile, Photo, Camera Challenge & Core Endpoints

| Area | Endpoints | Access / Notes |
| --- | --- | --- |
| Profile & Onboarding | `GET/PUT/DELETE /api/v1/profile/me`, `POST /api/v1/profile/onboarding/complete` | Allows incomplete users; `visibility: PUBLIC` blocked before completion. |
| Preferences & Schedule | `GET/PUT /api/v1/profile/preferences`, `GET/POST/PUT/DELETE /api/v1/schedules`, `GET /api/v1/schedules/compare/:peerId` | Visibility-gated comparison (`SUMMARY` / `CONNECTIONS` / `HIDDEN`). |
| Private Photos | `POST /api/v1/profile/photo`, `DELETE /api/v1/profile/photo`, `GET /api/v1/profile/photo/file/:key` | `sharp` validation + WebP EXIF stripping; HMAC-signed short-lived URLs (`300s`). |
| Blink & Nod Challenge | `GET /api/v1/liveness/status`, `POST /api/v1/liveness/challenges`, `POST /api/v1/liveness/challenges/submit` | Experimental only; hashed CSPRNG nonce, random order, no raw video stored. |
| Matching & Social | `/api/v1/matches`, `/api/v1/connections`, `/api/v1/conversations`, `/api/v1/groups` | Protected by `requireAuth` + `requireOnboardingComplete` (`403` if incomplete). |
| Safety | `GET/POST /api/v1/blocks`, `DELETE /api/v1/blocks/:blockedId`, `GET /api/v1/reports/mine`, `POST /api/v1/reports` | Block revokes connections, closes chats, hides matches, blocks signed photos. |
| Admin & Moderation | `GET /api/v1/admin/reports`, `POST /api/v1/admin/reports/:id/action`, `GET /api/v1/admin/audit-logs`, `GET /api/v1/admin/verification-records` | `MODERATOR`/`ADMIN` for reports; **`ADMIN` only** for audit logs & verification records (all audited). |

---

## Camera Permission Requirements & Privacy

- Camera APIs (`getUserMedia`) require **HTTPS** in production (`http://localhost` works in local development).
- Production Nginx ([frontend/nginx.conf](frontend/nginx.conf)) sets `Permissions-Policy "geolocation=(), microphone=(), camera=(self)"` so same-origin camera capture works in deployed containers.
- Camera access is requested only after explicit user interaction and explanation.
- Users can revoke camera permission anytime via browser settings (Chrome/Edge: Site settings → Camera; Safari: Settings → Safari → Camera; Firefox: Lock icon → Permissions → Camera), documented in-app at `/safety`.
- No raw camera video or facial biometric templates are uploaded or stored.
- Expired `LivenessChallenge` records are pruned after `LIVENESS_RETENTION_DAYS` (default `30` days) by `npm run job:maintenance -w backend`.

### Self-Hosted Facial Detection Assets

Facial landmark detection loads locally from `frontend/public/mediapipe/` (copied to `frontend/dist/mediapipe/` on build) using Vite's `BASE_URL`—no runtime CDN requests are required:

- `frontend/public/mediapipe/models/face_landmarker.task` (`3,758,596` bytes)
- `frontend/public/mediapipe/wasm/vision_wasm_internal.js` (`345,233` bytes)
- `frontend/public/mediapipe/wasm/vision_wasm_internal.wasm` (`13,793,926` bytes)
- `frontend/public/mediapipe/wasm/vision_wasm_module_internal.js` (`345,266` bytes)
- `frontend/public/mediapipe/wasm/vision_wasm_module_internal.wasm` (`13,793,942` bytes)

When upgrading `@mediapipe/tasks-vision` in `frontend/package.json`, re-copy the matching WASM files from `node_modules/@mediapipe/tasks-vision/wasm/` into `frontend/public/mediapipe/wasm/` so runtime and JS bundle versions stay aligned. In production Nginx, `/mediapipe/` explicitly serves `.wasm` as `application/wasm`, `.js` as `application/javascript`, and `.task` as `application/octet-stream` with 30-day caching.

---

## Environment Variables

Copy templates and configure secrets (never commit `.env` files):

### Backend (`backend/.env` from `backend/.env.example`)
| Variable | Purpose | Default / Example |
| --- | --- | --- |
| `PORT` | API listen port | `3001` |
| `NODE_ENV` | Enables `Secure` cookies & `trust proxy` when `production` | `development` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/roommate?schema=public` |
| `CORS_ORIGIN` | Comma-separated allowed browser origins | `http://localhost:5173` |
| `APP_URL` | Public frontend URL for email verification/reset links | `http://localhost:5173` |
| `SESSION_COOKIE_NAME` | HttpOnly session cookie name | `rm_session` |
| `OAUTH_NONCE_COOKIE_NAME` | HttpOnly OAuth nonce cookie name | `rm_oauth_nonce` |
| `SESSION_TTL_DAYS` | Session duration in days | `30` |
| `BCRYPT_ROUNDS` | bcrypt cost factor | `12` |
| `RATE_LIMIT_WINDOW_MINUTES` | Rate-limit window | `15` |
| `RATE_LIMIT_MAX_REQUESTS` | Max auth requests per window per IP | `20` |
| `EMAIL_VERIFICATION_TTL_MINUTES` | Email verification token TTL | `30` |
| `EMAIL_VERIFICATION_COOLDOWN_SECONDS` | Per-account resend cooldown | `60` |
| `EMAIL_VERIFICATION_RESEND_LIMIT` | Max resends per window per IP | `5` |
| `NOTIFICATION_PROVIDER` | Email/SMS adapter (`log` default — replace in prod) | `log` |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID | `your-google-oauth-client-id.apps.googleusercontent.com` |
| `PRIVATE_STORAGE_DIR` | Private local photo directory (swap to S3/R2 in prod) | `backend/.private-storage/photos` |
| `PHOTO_SIGNING_SECRET` | **Required stable secret in prod** for HMAC photo URLs | long random hex string |
| `PHOTO_URL_TTL_SECONDS` | Signed private photo URL lifetime | `300` |
| `MAX_PHOTO_BYTES` | Maximum raw upload bytes | `5242880` (5 MB) |
| `LIVENESS_CHALLENGE_TTL_SECONDS` | Blink/nod challenge expiry | `120` |
| `LIVENESS_MAX_ATTEMPTS` | Max retries per challenge | `3` |
| `LIVENESS_RETENTION_DAYS` | Retention before pruning old challenges | `30` |

### Frontend (`frontend/.env` from `frontend/.env.example`)
| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | API base path (`/api/v1` in dev with Vite proxy) |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID (must match backend) |

---

## Google OAuth Setup

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Create an **OAuth 2.0 Client ID** of type **Web application**.
3. Add **Authorized JavaScript origins**:
   - Local dev: `http://localhost:5173`
   - Production: `https://your-production-domain.com`
4. Copy the Client ID into **both** `backend/.env` (`GOOGLE_CLIENT_ID`) and `frontend/.env` (`VITE_GOOGLE_CLIENT_ID`).
5. Never commit real credentials or client secrets (GIS ID-token flow uses only the public Client ID).

## Email Provider Setup

`backend/src/lib/notifications.js` ships with a safe non-sending `log` adapter so local/test runs never leak tokens or send real emails. Before public launch, implement a production adapter (e.g. AWS SES, Postmark, or Resend) for `email_verification`, `password_reset`, and `welcome` templates and set `NOTIFICATION_PROVIDER` accordingly.

---

## Database Migrations

Versioned migrations live in `backend/prisma/migrations/` (6 total):
1. `0_init` — baseline schema
2. `20261227000000_email_verification` — `EmailVerification` + `User_email_lower_key` case-insensitive trimmed unique index
3. `20261227010000_oauth_accounts` — `OAuthAccount`, nullable `User.password_hash`, `UserProfile.avatar_url`
4. `20261227020000_onboarding_completion` — `onboarding_completed_at`, `show_avatar`, `visibility` default `'HIDDEN'`, backfill for existing complete profiles
5. `20261227030000_liveness_challenge` — `LivenessStatus` enum + `LivenessChallenge` table
6. `20261227040000_verification_record_timestamps` — `VerificationRecord.created_at` & `completed_at`

Apply in any environment:
```bash
npx --workspace=backend prisma migrate deploy
npx --workspace=backend prisma generate
```

---

## Local Development

```bash
# 1. Install dependencies
npm ci

# 2. Start PostgreSQL & Redis (note: docker-compose.override.yml maps Postgres to 5433 locally if needed)
docker compose up -d postgres redis

# 3. Configure environment files
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 4. Run migrations, generate client, and optionally seed demo data (password: ChangeMe123!)
npx --workspace=backend prisma migrate deploy
npx --workspace=backend prisma generate
npm run seed -w backend

# 5. Start backend (http://localhost:3001) and frontend (http://localhost:5173)
npm run dev:backend
npm run dev:frontend
```

Demo accounts (all verified & onboarding-complete, password `ChangeMe123!`):
- Members: `aarav.demo@example.com`, `diya.demo@example.com`, `kabir.demo@example.com`, `meera.demo@example.com`, `ananya.demo@example.com`, `rohan.demo@example.com`
- Staff: `mod.demo@example.com` (`MODERATOR`), `admin.demo@example.com` (`ADMIN`)

### Tests & Build
```bash
npm test -w backend
npm run build -w frontend
```

---

## Production Deployment Checklist

- **HTTPS, Secure Cookies & Camera Headers**: Terminate TLS at reverse proxy/load balancer, set `NODE_ENV=production`, `TRUST_PROXY=true`, and exact `CORS_ORIGIN`/`APP_URL` origins. Cookies automatically get `Secure` + `HttpOnly` + `SameSite=Lax`. Ensure reverse proxies preserve `Permissions-Policy: camera=(self)` and serve `/mediapipe/` with `application/wasm` for `.wasm` files (configured in [frontend/nginx.conf](frontend/nginx.conf)).
- **Self-Hosted MediaPipe Assets**: Verify `frontend/public/mediapipe/` (`face_landmarker.task` + matching `@mediapipe/tasks-vision` WASM files) is present in the build artifact (`frontend/dist/mediapipe/`).
- **Stable Secrets**: Set strong random `PHOTO_SIGNING_SECRET` (do not rely on dev fallback) and rotate credentials securely.
- **External Services Still Required Before Public Launch**:
  1. Production **Email / SMS provider** replacing the `log` adapter in `backend/src/lib/notifications.js`.
  2. **Google OAuth 2.0 Web Client ID** configured for the production domain.
  3. **S3 / R2 / GCS private object storage** replacing local disk storage for multi-instance deployments.
  4. **Redis 7** wired for distributed rate limiting (`rate-limit-redis`), OAuth token replay cache, and `@socket.io/redis-adapter`.
  5. **Production liveness / KYC provider** if identity verification badges are ever desired (do not rely on client-side blink/nod checks).
  6. **Admin MFA** (TOTP/WebAuthn) for `MODERATOR`/`ADMIN` accounts.
  7. **Legal & compliance sign-off** (DPDP Act 2023 / Rules 2025, CERT-In, retention schedule, 18+ age verification).
  8. **Scheduled maintenance job**: run `npm run job:maintenance -w backend` on a cron/scheduler to expire old connections, tokens, sessions, and prune expired `LivenessChallenge` rows.

See [docs/SECURITY.md](docs/SECURITY.md) for the detailed security & privacy architecture.
