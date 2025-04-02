# Geo Shalmani TMS - Backend

Node.js, Express, Mongoose/MongoDB REST API for Geo Shalmani Carriage Company.
The API is a modular monolith at `/api/v1` and also serves the existing static UI
from `../ui-desgins` when that folder is present.

Status: **implemented and verified** (13 December 2026). The UI prototype still uses
its own demo data; wiring the screens to this API is the remaining integration step.

## Stack

- Node.js 20+ (ES modules)
- Express 4
- MongoDB + Mongoose
- JWT in httpOnly cookies + bcrypt (cost 12)
- Zod validation
- Cloudinary image uploads (optional)
- Nodemailer with Gmail App Password (optional)

## Quick start

```bash
cd backend
npm install
cp .env.example .env       # Windows: copy .env.example .env
# edit .env and set the JWT secrets / Mongo URI / admin credentials
npm run seed               # OPTIONAL: destructive demo reset (see below)
npm run dev                # nodemon, or: npm start
```

Open <http://localhost:5000/health> for the health check and
<http://localhost:5000/> for the static UI (when `ui-desgins/` exists).

The seed is for local demonstration only. It clears demo collections and imports
the data from `ui-desgins/assets/js/data.js`. It refuses to run with
`NODE_ENV=production` unless `--force` is supplied.

Demo credentials created by the current local seed:

```text
Email:    admin@geoshalmani.com
Password: ChangeMe123!
```

These are development defaults. Change the password after first login and never
reuse it in production.

If an admin already exists, `npm run seed` keeps the existing password. Use the
admin script to set a new one:

```bash
npm run create-admin -- --email admin@example.com --password "StrongPass123" --update
npm run create-admin -- --email user@example.com --password "StrongPass123" --role accountant
```

## Environment

Copy `.env.example` to `.env`. Important values:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production`. |
| `PORT` | API port, default `5000`. |
| `MONGODB_URI` | MongoDB connection string, e.g. `mongodb://127.0.0.1:27017/geo_shalmani_tms`. |
| `TRUST_PROXY` | Set `true` when running behind a reverse proxy (needed for secure cookies and correct client IPs). |
| `BODY_LIMIT` | JSON/urlencoded body limit, default `1mb`. |
| `JWT_SECRET` | Access-token secret; required and at least 32 characters in production. |
| `JWT_EXPIRES_IN` | Access-token lifetime, default `15m`. |
| `JWT_REFRESH_SECRET` | Refresh-token secret; required and at least 32 characters in production. |
| `JWT_REFRESH_EXPIRES_IN` | Refresh-token lifetime, default `7d`. |
| `COOKIE_SECRET` | Optional cookie parser secret. |
| `COOKIE_DOMAIN` | Optional cookie domain for a shared parent domain. |
| `CLIENT_ORIGIN` | Comma-separated CORS allowlist, e.g. `https://tms.example.com`. |
| `CLOUDINARY_*` | Cloud name, API key, API secret, folder, upload max MB. Optional. |
| `GMAIL_USER` | Gmail address for SMTP. |
| `GMAIL_APP_PASSWORD` | 16-character Gmail App Password (2-Step Verification must be on). |
| `MAIL_FROM` | From header, e.g. `Geo Shalmani TMS <sender@gmail.com>`. |
| `ADMIN_EMAIL` | Default email for `create-admin` and seed. |
| `ADMIN_PASSWORD` | Local script password, not a production secret store. |
| `SEED_ADMIN_PASSWORD` | Password used when the seed creates a new admin. |
| `STATIC_UI_DIR` | Optional absolute/relative path to the UI folder. Defaults to `../ui-desgins`. |

Cloudinary and Gmail are optional. Uploads return `503` when Cloudinary is not
configured; email attempts are recorded in `EmailLog` with `status: "failed"` and
do not fail the API request.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with nodemon. |
| `npm start` | Start the production-style server. |
| `npm run seed` | Destructive demo reset from the UI sample data. |
| `npm run create-admin` | Create or update an admin/accountant/viewer user. |
| `npm run reconcile` | Dry-run ledger reconciliation; add `--fix` to correct caches. |
| `npm test` | Unit tests (no database needed). |
| `npm run test:api` | Integration tests against MongoDB. |

Run the API tests with a real local MongoDB (the test database is dropped afterwards):

```bash
# optional: node --env-file=.env does not replace MONGODB_URI_TEST
set MONGODB_URI_TEST=mongodb://127.0.0.1:27017/geo_shalmani_tms_test
npm run test:api
```

The tests default to `mongodb://127.0.0.1:27017/geo_shalmani_tms_test` if
`MONGODB_URI_TEST` is not set.

## API conventions

Base URL: `/api/v1`

Success:

```json
{
  "success": true,
  "message": "Salary record created.",
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 42, "pages": 3 }
}
```

Error:

```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": [{ "field": "amount", "message": "Must be greater than zero." }]
}
```

- Money is a whole-PKR integer. The server calculates all totals; client totals
  are ignored.
- Dates are ISO timestamps. Month keys are `YYYY-MM` in the `Asia/Karachi` timezone.
- List endpoints accept `?page=&limit=&search=&sort=`.
- `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict,
  `422` business rule, `429` rate limited.
- Financial deletes are voids (`voidedAt`) where the data model calls for them.
  Spare-part deletion is a hard delete with an audit entry, matching the UI model.

## Authentication and roles

- `POST /auth/login` sets `accessToken` (httpOnly, path `/`) and `refreshToken`
  (httpOnly, path `/api/v1/auth`).
- `POST /auth/refresh` rotates both cookies.
- `POST /auth/logout` clears them.
- `GET /auth/me` returns the signed-in user.
- `PATCH /auth/password` changes the password and invalidates all older sessions
  through `tokenVersion`.
- Roles: `admin`, `accountant`, `viewer`. Reads are available to signed-in users;
  writes require `admin` or `accountant`.
- Login is rate limited to 10 attempts per 15 minutes per IP; write routes have a
  separate limiter.

## Routes

### System

```text
GET /health
GET /api/v1/health
GET /api/v1/
```

### Staff and salaries

```text
GET    /staff
POST   /staff
GET    /staff/:id
PATCH  /staff/:id
GET    /staff/:id/account?month=2026-12
GET    /staff/:id/history

GET    /staff/:staffId/salary-months
POST   /staff/:staffId/salary-months
PATCH  /salary-months/:id
DELETE /salary-months/:id
GET    /salary-months/:id/payments
POST   /salary-months/:id/payments
DELETE /salary-payments/:id
```

Salary rules:

```text
effective salary = salary / 30 * daysWorked - deduction
net              = max(0, salary - advance - debit)
remaining        = max(0, net - paidTotal)
card paid        = advance + paidTotal
```

- One active salary month per `(staff, monthKey)`, enforced by a partial unique index.
- A payment cannot exceed the remaining balance; the update uses an atomic
  conditional `$inc` guard and rolls back if the payment insert fails.
- A month with payments cannot be voided until the payments are voided first.
- Editing a month cannot make `net` lower than the amount already paid.
- Every create/update/void writes an audit entry.

### Bank accounts

```text
GET    /bank-accounts
POST   /bank-accounts
GET    /bank-accounts/:id
PATCH  /bank-accounts/:id
GET    /bank-accounts/summary?month=2026-12
GET    /bank-accounts/:id/transactions
POST   /bank-accounts/:id/transactions
PATCH  /bank-accounts/transactions/:id
DELETE /bank-accounts/transactions/:id
```

Balances are derived, never accepted from the client:
`openingBalance + received - sent`.

### Pending payments (receivables)

```text
GET    /pending-payments
POST   /pending-payments
GET    /pending-payments/summary
GET    /pending-payments/:id
PATCH  /pending-payments/:id
DELETE /pending-payments/:id
GET    /pending-payments/:id/receipts
POST   /pending-payments/:id/receipts
DELETE /pending-payments/receipts/:id
```

`status` is derived server-side: `pending`, `partial`, or `paid`. Receipts use an
atomic conditional guard so concurrent receipts cannot overpay a receivable.

### Spare parts

```text
GET    /spare-parts
POST   /spare-parts
GET    /spare-parts/summary?month=2026-12
PATCH  /spare-parts/:id
DELETE /spare-parts/:id
```

`total = qty * unitPrice` is computed on the server. Status is `Paid` or `Pending`.

### Investments

```text
GET    /investments
POST   /investments
GET    /investments/summary?month=2026-12
PATCH  /investments/:id
DELETE /investments/:id
```

Investments can reference a bank account as their source. Voiding an investment
keeps the record with `voidedAt`. Categories are free strings so new categories do
not require a migration.

### Dashboard, exports, uploads, notifications

```text
GET  /dashboard/summary
GET  /dashboard/activity?page=1&limit=20

GET  /exports/salary/:staffId.csv
GET  /exports/salary/:staffId

POST   /uploads/image                 # multipart field: file
DELETE /uploads/*                     # publicId in path, query, or JSON body

POST /notifications/salary-statement  # { staffId, email, monthKey? }
POST /notifications/payment-reminder  # { pendingPaymentId, email }
POST /notifications/payment-receipt   # { receiptId, email }
POST /notifications/test-email        # { email }
```

Uploads are validated for JPEG/PNG/WebP/GIF MIME type and `UPLOAD_MAX_MB` size.
Cloudinary public IDs are stored with the related records. Email failures are logged,
not thrown, so a statement can still be recorded when SMTP is down.

## Data integrity and security

- bcrypt cost 12; password hashes are `select: false` and excluded from JSON.
- JWT httpOnly cookies, token versioning after password changes.
- Helmet, CORS allowlist, compression, body-size limits, request IDs.
- Zod validation for every write route and query filters.
- Mongo operator/dotted-key sanitization and ObjectId validation.
- Rate limits on login, all API reads, and writes.
- Partial unique indexes for active salary months, unique user email, unique bank
  account name/number, sparse unique CNIC.
- Audit log on financial and staff mutations; audit entries are append-only.
- Graceful shutdown on `SIGINT`/`SIGTERM`, unhandled rejection, uncaught exception.
- Production errors hide internals and stack traces.

## Reconciliation and backups

The API updates cached totals atomically and rolls back on a failed insert. To check
for drift (for example after a manual database change), run:

```bash
npm run reconcile        # report only; exits non-zero if drift is found
npm run reconcile -- --fix
```

Back up MongoDB with the standard tools:

```bash
mongodump --uri="mongodb://127.0.0.1:27017/geo_shalmani_tms" --out=backups/2026-12-13
mongorestore --uri="mongodb://127.0.0.1:27017/geo_shalmani_tms" backups/2026-12-13/geo_shalmani_tms
```

Cloudinary assets are not included in a MongoDB dump. Keep Cloudinary credentials
and account backups separately. Test a restore on a staging database before relying
on it.

## Production notes

1. Set `NODE_ENV=production`, strong `JWT_SECRET`/`JWT_REFRESH_SECRET`, and a real
   `MONGODB_URI` with authentication enabled.
2. Serve the app over HTTPS. Secure cookies are enabled automatically in production,
   so plain HTTP will not keep a login session.
3. If a reverse proxy terminates TLS, set `TRUST_PROXY=true`.
4. Set `CLIENT_ORIGIN` to the exact browser origin(s); the development localhost
   allowance is disabled in production.
5. Keep `.env` out of source control. `.env.example` contains names only.
6. Configure Cloudinary before using uploads and a Gmail App Password before expecting
   emails to be sent. Both are optional for the core finance flows.
7. Point `STATIC_UI_DIR` at the built UI if it is not in `../ui-desgins`.
8. Use `npm run create-admin` for real accounts; do not ship the demo seed password.

## Known limitations / next steps

- The static UI is served by Express but still uses the prototype's in-memory demo
  data. It needs a small `api.js` adapter and page wiring to consume this API.
- Email delivery is synchronous and logged; there is no background retry worker.
- PDF statements are left to browser print, as agreed in the phase-1 assumptions.
- There is no Excel import command yet; the current import path is the demo seed.
- Salary and receivable cache reconciliation is available as a manual script, not a
  scheduled job.
