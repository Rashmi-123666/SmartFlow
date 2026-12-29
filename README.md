# SmartFlow CRM — Full-Stack CRM & Business Automation Platform

SmartFlow CRM is a multi-tenant, workspace-isolated Customer Relationship Management platform built with **React 19**, **Vite**, **Tailwind CSS v4**, **Node.js 22**, **Express**, and **TiDB Cloud (MySQL-compatible)**. It supports customer and lead management, atomic lead conversion, Kanban sales pipeline with weighted revenue forecasting, timezone-aware follow-up scheduling, activity timelines, unified dashboard/reports analytics, safe CSV exports, and an optional server-side Gemini AI assistant.

> **Live Demo & Source Links**
> - **Live Demo**: https://smartflow-crm-business-automation.ai.studio
> - **GitHub Repository**: https://github.com/Rashmi-123666/SmartFlow

---

## Screenshots

Screenshots are not currently committed in this repository. To add them, place captured PNG files in a `docs/screenshots/` folder (for example: `dashboard.png`, `pipeline.png`, `customers.png`, `reports.png`) and link them here with standard Markdown image syntax.

## Application Screenshots

### Dashboard
![SmartFlow Dashboard](screenshots/dashboard_.png)

### Sales Pipeline
![SmartFlow Sales Pipeline](screenshots/pipeline.png)

### Lead Management
![SmartFlow Lead Management](screenshots/leads.png)

---

## Key Features

- **Authentication & Multi-Workspace Isolation**: Email/password registration (optional starter sample data), login, logout, immediate JWT revocation via per-user `token_version`, password rotation, and strict `workspace_id` scoping across every query and mutation.
- **Dashboard (`30d` / `6m` / `ytd`)**: Live database-driven KPIs (customers, leads, active deals with open and weighted pipeline values, converted leads, pending/overdue follow-ups, monthly revenue), period-consistent revenue bar chart, lead stage breakdown, recent activities, and upcoming follow-ups. Neutral badges (`No prior data`) appear when historical comparison data is absent.
- **Customers & Leads Management**:
  - Server-side search, status filtering, source filtering (leads), allowlisted column sorting, and pagination (`limit` capped at `100`).
  - Full CRUD modals with strict input validation and custom confirmation dialogs.
  - **Atomic Lead Conversion** (`POST /api/leads/:id/convert`) wrapped in a database transaction to prevent duplicate customer creation under concurrent requests (`[200, 409]`).
  - **Activity Timelines** inside Customer and Lead details modals showing related activities, linked deals (with probability and weighted value), and linked follow-ups.
- **Sales Pipeline (Kanban)**: Drag-and-drop and accessible stage selector across `New`, `Contacted`, `Qualified`, `Proposal Sent`, `Won`, and `Lost`. Supports editing deal details and win probability (`0–100`, locked to `100` for `Won` and `0` for `Lost`), with live weighted forecast calculation:
  - Open pipeline value, **Weighted forecast** (`SUM(open value × probability / 100)`), Realized Won (excluded from open forecast to prevent double-counting), and Lost totals.
- **Follow-up Management**: Timezone-aware scheduling using `due_at` stored as UTC ISO-8601 and interpreted in the workspace IANA timezone (DST-safe). Categories (`overdue` / `today` / `upcoming`) are computed dynamically, while legacy rows with `due_at IS NULL` safely fall back to their stored category. Supports editing and optional workspace-validated customer/lead links.
- **Reports & Analytics**: Period-selectable (`30d` / `6m` / `ytd`) summary KPIs, revenue trend chart, lead source share, pipeline forecast strip, and monthly performance table backed by the shared `server/services/analyticsService.js` service (matching Dashboard figures identically).
- **Safe CSV Exports**: Authenticated exports for Customers, Leads, and Reports with RFC 4180 escaping, CWE-1236 formula-injection neutralization (keeping finite numbers numeric), `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.
- **Settings**: Manage profile info, business name/industry/currency/timezone, default landing view & notification preferences, and password change (invalidating prior tokens).
- **AI Assistant (Optional — Disabled by Default)**: Read-only Gemini integration implemented strictly on the Express backend (`server/routes/ai.js`). **Gemini requires `GEMINI_API_KEY` to be configured on the server; live Gemini response generation has not yet been verified in this environment.** Without the key, `/api/ai/status` returns `{ configured: false }` and `/api/ai/assist` returns a clear `503` configuration error without crashing the app.

---

## Architecture & Tech Stack

```text
Browser (React 19 SPA + React Router v7 + Route-Level Lazy Chunks)
   │  HTTPS / Same-Origin JSON & CSV Requests
   │  (HttpOnly session cookie + in-memory Bearer token)
   ▼
Express Server (server.ts → server/app.js)
   ├── Security headers / CSP, safe JSON request logger, rate limiter
   ├── Auth & workspace scoping middleware (server/middleware/auth.js)
   ├── Route handlers (server/routes/*.js)
   ├── Shared services (analyticsService.js, aiContext.js)
   └── Utilities (csv.js, deals.js, scheduling.js, validation.js)
   ▼
Database Layer (server/db.js)
   ├── Production: TiDB Cloud / MySQL 8+ (TLS 1.2+ with CA certificate)
   └── Automated Tests: Isolated temporary SQLite via Node 22 node:sqlite
```

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, React Router v7, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons |
| Backend | Node.js v22, Express 4, `jsonwebtoken`, `bcryptjs`, `mysql2`, `dotenv`, `@google/genai` (optional) |
| Database | TiDB Cloud / MySQL 8+ in production; Node 22 built-in `node:sqlite` (`DatabaseSync`) for isolated tests |
| Testing | Node.js built-in test runner (`node:test`) & `node:assert/strict` |
| Language & Tooling | JavaScript (ESM) frontend/backend, `server.ts` entry point, `tsc --noEmit` linting |

---

## Project Structure

```text
.
├── index.html                  # App entry HTML & Google Fonts metadata
├── metadata.json               # App name/description & capability manifest
├── package.json                # Scripts & dependencies
├── public/
│   └── favicon.ico             # Served at /favicon.ico and copied to dist/
├── server.ts                   # Express + Vite dev / static production entry point
├── server/
│   ├── app.js                  # Express API app factory, headers, routing, error handler
│   ├── db.js                   # TiDB/MySQL & SQLite adapters, additive migrations, index verification
│   ├── schema.sql              # Canonical MySQL 8+ / TiDB relational schema (8 tables, 9 indexes)
│   ├── seed.js                 # Optional starter workspace data generator
│   ├── middleware/
│   │   ├── auth.js             # JWT sign/verify, cookie helpers, token_version check
│   │   ├── rateLimit.js        # In-memory sliding-window rate limiter with Retry-After
│   │   └── requestLogger.js    # Safe structured JSON API logger (no secrets/bodies/query strings)
│   ├── routes/
│   │   ├── ai.js               # GET /status, POST /assist (optional Gemini)
│   │   ├── analytics.js        # GET /dashboard, /activities, /reports, /reports/export
│   │   ├── auth.js             # Register, login, logout, me, forgot-password (501)
│   │   ├── customers.js        # CRUD, search/filter/sort/pagination, timeline, CSV export
│   │   ├── deals.js            # CRUD, stage patch, probability & weighted forecast
│   │   ├── followUps.js        # CRUD, toggle, timezone-aware due_at scheduling
│   │   ├── leads.js            # CRUD, search/filter/sort/pagination, convert, timeline, CSV export
│   │   └── settings.js         # Profile, business, preferences, password rotation
│   ├── services/
│   │   ├── aiContext.js        # Minimum workspace-scoped CRM context builder for AI prompts
│   │   └── analyticsService.js # Shared dashboard/report calculations & period comparisons
│   └── utils/
│       ├── csv.js              # RFC 4180 escaping, CWE-1236 neutralization, safe downloads
│       ├── deals.js            # Stage defaults, probability validation, forecast math
│       ├── scheduling.js       # DST-safe due_at conversion & dynamic category derivation
│       └── validation.js       # Positive ID, email, password, timezone, enum & amount validators
├── src/
│   ├── main.jsx                # BrowserRouter bootstrap
│   ├── App.jsx                 # Route definitions, auth guards & React.lazy code splitting
│   ├── index.css               # Tailwind v4 @import and @theme design tokens
│   ├── components/             # Layout, Modal, ConfirmDialog, StatusBadge
│   ├── pages/                  # Lazy-loaded route pages (9 modules)
│   ├── services/api.js         # Fetch wrapper (in-memory Bearer token) + downloadCsv helper
│   └── utils/format.js         # Currency, initials & relative time formatters
└── tests/
    ├── helpers/testApp.js      # Isolated temp SQLite test server harness
    ├── unit/                   # 7 unit test files
    └── integration/            # 6 integration test files
```

---

## API Overview

All endpoints except `/api/health` and public `/api/auth/*` routes require authentication (`HttpOnly` cookie or `Authorization: Bearer <token>`).

| Group | Endpoints |
| --- | --- |
| **Health** | `GET /api/health` (minimal readiness payload: `ok`, `database`, `databaseName`, SSL flags, `tablesReady`, `indexesReady`) |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/forgot-password` (`501` — email delivery not configured), `GET /api/auth/me` |
| **Dashboard & Reports** | `GET /api/dashboard?range=30d\|6m\|ytd`, `GET /api/activities`, `GET /api/reports?range=30d\|6m\|ytd`, `GET /api/reports/export?range=30d\|6m\|ytd` |
| **Customers** | `GET /api/customers` (`search`, `status`, `sortBy`, `sortDir`, `page`, `limit`), `GET /api/customers/export`, `GET /api/customers/:id/timeline`, `POST /api/customers`, `PUT /api/customers/:id`, `DELETE /api/customers/:id` |
| **Leads** | `GET /api/leads` (`search`, `status`, `source`, `sortBy`, `sortDir`, `page`, `limit`), `GET /api/leads/export`, `GET /api/leads/:id/timeline`, `POST /api/leads`, `PUT /api/leads/:id`, `POST /api/leads/:id/convert`, `DELETE /api/leads/:id` |
| **Deals** | `GET /api/deals`, `POST /api/deals`, `PUT /api/deals/:id`, `PATCH /api/deals/:id/stage`, `DELETE /api/deals/:id` |
| **Follow-ups** | `GET /api/follow-ups`, `POST /api/follow-ups`, `PUT /api/follow-ups/:id`, `PATCH /api/follow-ups/:id/toggle`, `DELETE /api/follow-ups/:id` |
| **Settings** | `GET /api/settings`, `PUT /api/settings/profile`, `PUT /api/settings/business`, `PUT /api/settings/preferences`, `PUT /api/settings/password` |
| **AI Assistant** | `GET /api/ai/status`, `POST /api/ai/assist` (returns `503` when `GEMINI_API_KEY` is not set) |

---

## Database Design

Canonical schema is defined in `server/schema.sql` (MySQL 8+ / TiDB Cloud compatible) with **8 tables**:
1. `workspaces` — tenant metadata, currency, IANA timezone, default landing view, notification preferences
2. `users` — workspace member accounts, bcrypt `password_hash`, `token_version` for JWT revocation
3. `customers` — workspace customer records and lifecycle status (`Active`, `Onboarding`, `Inactive`)
4. `leads` — prospect pipeline records, source, estimated value, status, optional `converted_customer_id`
5. `deals` — Kanban opportunities, stage, `probability` (`0–100`), optional `customer_id` and `lead_id`
6. `follow_ups` — reminders with UTC ISO `due_at` (nullable for legacy rows), fallback `category`, completion flag
7. `activities` — workspace activity feed linked optionally to `related_customer_id` and `related_lead_id`
8. `monthly_metrics` — optional workspace-month metric table

### Additive Workspace Indexes (`9/9`)
Startup checks `INFORMATION_SCHEMA.STATISTICS` (MySQL/TiDB) or executes `CREATE INDEX IF NOT EXISTS` (SQLite) idempotently:
- `idx_users_workspace_id` on `users (workspace_id)`
- `idx_customers_workspace_status_id` on `customers (workspace_id, status, id)`
- `idx_leads_workspace_status_id` on `leads (workspace_id, status, id)`
- `idx_deals_workspace_stage_id` on `deals (workspace_id, stage, id)`
- `idx_follow_ups_workspace_completed_id` on `follow_ups (workspace_id, completed, id)`
- `idx_follow_ups_workspace_due_at` on `follow_ups (workspace_id, completed, due_at)`
- `idx_activities_workspace_created_id` on `activities (workspace_id, created_at, id)`
- `idx_activities_workspace_customer` on `activities (workspace_id, related_customer_id, id)`
- `idx_activities_workspace_lead` on `activities (workspace_id, related_lead_id, id)`

---

## Environment Variables

Configure variables in `.env` locally (never commit secrets) or via your hosting platform's secret manager. See `.env.example` for the template.

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Recommended | `development` or `production`. Production disables SQLite fallback and enables strict CSP. |
| `PORT` | Optional | Server port (defaults to `3000`). |
| `JWT_SECRET` | **Yes** | Strong random secret used to sign/verify JWTs (server exits if missing). |
| `DB_HOST` | **Yes** (MySQL/TiDB) | TiDB Cloud or MySQL hostname. |
| `DB_PORT` | Optional | Database port (defaults to `4000` for TiDB Cloud). |
| `DB_USER` | **Yes** (MySQL/TiDB) | Database username. |
| `DB_PASSWORD` | **Yes** (MySQL/TiDB) | Database password. |
| `DB_NAME` | **Yes** (MySQL/TiDB) | Database name (e.g., `smartflow`). |
| `DB_SSL` | Optional | Enables TLS connection (`true` recommended/required for TiDB Cloud). |
| `DB_SSL_CA_BASE64` | **Yes** (TiDB TLS) | Base64-encoded CA certificate decoded to PEM server-side. |
| `APP_URL` | Optional | Public origin URL injected by the hosting platform. |
| `GEMINI_API_KEY` | Optional | Server-side Gemini API key. **Not required** to run or deploy SmartFlow. Never prefix with `VITE_`. |
| `USE_SQLITE` | Tests/Local only | Set to `true` only for isolated automated tests or non-production local runs. Ignored/disallowed in production. |

---

## Local Setup

1. **Install dependencies** (Node.js 22+ required):
   ```bash
   npm install
   ```
2. **Create environment configuration**:
   ```bash
   cp .env.example .env
   ```
   Fill in `JWT_SECRET` and your TiDB Cloud / MySQL `DB_*` credentials (plus `DB_SSL_CA_BASE64` for TLS). `GEMINI_API_KEY` is optional.
3. **Run in development** (Express API + Vite middleware on port `3000`):
   ```bash
   npm run dev
   ```
4. **Verify health**:
   ```bash
   curl http://127.0.0.1:3000/api/health
   ```

---

## Security Measures

- **Authentication & Revocation**: `bcryptjs` password hashing (enforcing 8-char min and bcrypt 72 UTF-8 byte limit), signed JWT stored in `HttpOnly` cookie and JS memory (never `localStorage`), immediate revocation on logout and password change via `token_version`.
- **Workspace Isolation**: Every authenticated query and mutation scopes by `req.user.workspaceId`. Cross-workspace reads, timeline lookups, edits, deletes, and foreign-key links return `404` or `400`.
- **SQL Injection Prevention**: Parameterized queries everywhere; customer/lead sorting columns and directions are strictly allowlisted.
- **CSV Injection Protection (CWE-1236)**: String cells starting with formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`, including leading whitespace) are prefixed with `'`, while finite numbers remain numeric. All cells follow RFC 4180 quoting.
- **Rate Limiting & Payload Safety**: In-memory sliding-window limiters on login, registration, forgot-password, and AI endpoints (`429` + `Retry-After`). Express JSON body limit `1mb`, explicit `400` on malformed JSON, `413` on oversized bodies.
- **HTTP Headers & CSP**: `x-powered-by` disabled, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, conditional `Strict-Transport-Security`, and production Content Security Policy.
- **Safe Structured Logging**: `server/middleware/requestLogger.js` logs only method, path (query/hash stripped), status code, and duration — never passwords, request bodies, authorization headers, JWTs, cookies, or emails.
- **AI Safety**: `GEMINI_API_KEY` is read strictly server-side; prompts treat CRM data as read-only reference material and return minimal workspace context per question.

---

## Automated Testing

Run the full suite against isolated temporary SQLite databases (no TiDB credentials or Gemini key required):

```bash
npm test
```

The suite uses Node.js 22's built-in `node:test`, `node:assert/strict`, and `node:sqlite` (`--test-concurrency=1`), automatically cleaning up temporary `/tmp/smartflow-*.db` files:

- **Unit tests (`tests/unit/`)**: `analyticsService.test.js`, `csv.test.js`, `deals.test.js`, `rateLimit.test.js`, `requestLogger.test.js`, `scheduling.test.js`, `validation.test.js`
- **Integration tests (`tests/integration/`)**: `ai.test.js`, `auth.test.js`, `crm.test.js`, `database.test.js`, `isolation.test.js`, `phaseC.test.js`

Latest verified result: **57 tests across 13 suites — 57 passed, 0 failed, 0 skipped.**

---

## Build, Lint & Deployment Requirements

```bash
npm run lint     # Runs tsc --noEmit
npm run build    # Produces optimized route-split Vite bundle in dist/
npm start        # Runs node server.ts (Node 22 native TS execution)
```

For production deployment (e.g., Google Cloud Run):
- Set `NODE_ENV=production` so SQLite fallback is disabled and static assets in `dist/` are served with long-term immutable caching for `/assets/*` and `no-cache` for `index.html`.
- Provide `JWT_SECRET`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, and `DB_SSL_CA_BASE64` via server-side environment secrets.
- `GEMINI_API_KEY` is **not** required to build, start, or deploy SmartFlow.
- Verify readiness with `GET /api/health` (`ok: true`, `database: "mysql"`, `sslEnabled: true`, `schemaReady: true`, `tablesReady: "8/8"`, `indexesReady: "9/9"`).

---

## Known Limitations

- **Live Gemini AI is unverified**: Server-side Gemini integration is implemented and returns a graceful `503` when `GEMINI_API_KEY` is absent, but live generation against the Gemini API has not yet been tested in this environment.
- **No email delivery**: Password reset (`POST /api/auth/forgot-password`) honestly returns `501` because no outbound email provider is configured.
- **Single-role workspaces**: Team invitations and multi-role RBAC are not implemented; each account owns its isolated workspace.
- **No CSV import**: CSV export is supported for Customers, Leads, and Reports; bulk CSV import is out of scope.
- **In-memory rate limiting**: Rate-limit counters live in process memory and reset on server restart (a shared store such as Redis would be needed for multi-instance horizontal scaling).
- **Legacy unscheduled follow-ups**: Existing follow-up rows created before `due_at` remain `due_at: null` until edited with a specific date/time.
- **Reports CSV forecast separation**: Reports CSV exports realized closed-won revenue by period and intentionally omits open-pipeline weighted forecast from the summable revenue column to avoid double-counting.
- **Screenshots pending**: No UI screenshots are currently checked into the repository.
