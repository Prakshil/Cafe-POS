# Café POS — Architecture & Implementation Status

> **Status: Phase 4 complete.** This document describes the system as it is
> actually built. It replaces the original pre-implementation proposal (which
> assumed a green light theme, paise arithmetic, and Razorpay-only UPI).
>
> Last updated for the Phase 4 hardening pass.

## Product summary

A full-stack restaurant point-of-sale for a multi-branch café. It covers the
full service loop:

- **Admin** — branches, staff invites and roles, catalogue, floors/tables,
  payment settings, POS sessions, monthly reports.
- **Waiter** — floor view, order taking with variants/toppings, status updates,
  payment initiation.
- **Kitchen** — live order queue across item statuses.
- **Cashier** — pending payment confirmation, cash tendering/change, history.
- **Guest** — public self-order kiosk per table with UPI/cash checkout.

Realtime updates reach every role over Server-Sent Events.

## Tech stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript + Vite 8 |
| Styling | Tailwind CSS 3.4.17 + CSS custom properties (dark, warm-charcoal theme) |
| State | Zustand 5 (client) + TanStack React Query 5 (server) |
| Animation | Framer Motion |
| Charts / export | Recharts · jsPDF + jspdf-autotable |
| Backend | Node.js + Express 4 + TypeScript (ES2022, NodeNext) |
| Validation | Zod 4 |
| Database | PostgreSQL via Prisma 6 |
| Auth | JWT access token (15m) + refresh token (7d, httpOnly cookie) + 60s SSE ticket |
| Realtime | Server-Sent Events (SSE) |
| Payments | Cash, Card, UPI QR; demo confirmation / Razorpay webhook |

## Repository layout

```
Cafe-POS/
├── package.json                # npm workspaces: frontend, backend
├── .env.example                # documented runtime configuration
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma       # models + enums (generated client in prisma/generated)
│   │   └── seed*.mjs|ts        # users, catalogue, historical data
│   ├── src/
│   │   ├── index.ts            # Express app + route mounting
│   │   ├── env.ts              # environment validation
│   │   ├── lib/                # prisma, jwt, money, pricing, validation, errors, ...
│   │   ├── middleware/         # authenticate, authorize, sessionRequired, rateLimit, ...
│   │   ├── routes/             # auth, admin, session, products, floors, orders, payments, ...
│   │   ├── services/           # sse, payment, session, email, payment-config, product-image
│   │   └── types/              # Express Request augmentation
│   └── eslint.config.mjs       # flat ESLint config (src only)
└── frontend/
    └── src/
        ├── App.tsx             # lazy-loaded route table + Suspense
        ├── components/         # ui/ primitives, shared/ domain widgets, layout/ shells
        ├── hooks/              # useSSE, etc.
        ├── lib/                # api, queryClient, formatters, money, sse, chartTheme, errors
        ├── pages/              # auth, admin, waiter, kitchen, cashier, public
        ├── store/              # Zustand auth/branch/toast stores
        └── types/              # shared API/domain types
```

## Domain model

Prisma models: `Branch`, `User`, `PosSession`, `Floor`, `Table`, `Category`,
`Product`, `Variant`, `Topping`, `Order`, `OrderItem`, `Payment`,
`PaymentConfig`.

Enums: `Role`, `UserStatus`, `TableShape`, `OrderStatus`, `PaymentMethod`,
`PaymentStatus`, `ItemStatus`.

Notable rules:

- **Branches** scope floors, tables, sessions, orders, and user membership.
  Categories and products are global; payments config is a global singleton.
- **Order status:** `CREATED → SENT → PENDING → COOKING → READY → SERVED →
  PAYMENT_PENDING → PAID`, plus `CANCELLED`. Transitions are enforced server-side
  by role (`ORDER_STATUS_TRANSITIONS`), and item statuses move independently
  (`PENDING → COOKING → READY → SERVED`).
- **Snapshots:** `OrderItem` stores the product name, unit price, variant/topping
  selections, subtotal and tax at order time, so later catalogue edits never
  rewrite history.
- **Order numbers:** `ORD-YYYYMMDD-HHMMSSmmm-XXXX` generated with a crypto
  random suffix and retried on the unique constraint.

### Money handling

All monetary columns are `Float` in Postgres and are treated as **rupees**.
Arithmetic goes through `backend/src/lib/money.ts`:

- `roundMoney()` rounds to paise (2 dp) and collapses float drift.
- `sumMoney()`, `percentOf()`, `calculateTax()` round at each boundary.

The frontend formats amounts with `formatCurrency()` and never performs
authoritative pricing; the server reprices every order from the catalogue in
`pricing.ts`.

## Auth, sessions, and access control

- Login returns an access token plus an httpOnly refresh cookie scoped to
  `/api/auth`.
- Access tokens carry `{ userId, role, email }`; refresh and invite tokens use
  separate secrets.
- `authenticate` verifies the token, loads the user with branches, and rejects
  disabled accounts.
- `authorize(...roles)` gates routes by role.
- `sessionRequired` blocks order/session-sensitive writes unless the selected
  branch has an active `PosSession`.
- Branch-scoped requests pass `X-Branch-Id`; `assertBranchAccess` verifies the
  user belongs to that branch.
- SSE uses a short-lived ticket (`/api/events?ticket=...`) because the native
  EventSource API cannot send an `Authorization` header.

## Payments

1. A waiter (or guest) initiates a payment for an order.
2. **Cash / Card** create a `PENDING` payment and put the order into
   `PAYMENT_PENDING`; the cashier confirms it. Cash confirmation validates the
   tendered amount and computes change.
3. **UPI** renders a QR built from the configured UPI ID. In demo mode
   (`DEMO_PAYMENTS_ENABLED`) guests can complete checkout through the public
   payment-intent page; otherwise a configured Razorpay webhook verifies the
   HMAC signature before marking the payment paid.
4. Confirmation writes the `PAID` state and broadcasts a realtime event.

The public self-order API is token-scoped and exposes:
`GET /api/self-order/bootstrap`, `POST /api/self-order/orders`,
`GET /api/self-order/orders/:id/status`,
`GET /api/self-order/orders/:id/payment-intent`,
`POST /api/self-order/orders/:id/pay`, and
`POST /api/self-order/orders/:id/payment-failure`.

## Realtime

`backend/src/services/sse.service.ts` is the in-process event bus. Clients are
registered per branch and role, and events are filtered before delivery.
Event families include order created/status changes, payment confirmation,
session opened/closing/closed, and table updates. The frontend consumes them in
`hooks/useSSE.ts` with reconnect/backoff, then updates React Query caches and
Zustand stores.

## Frontend routes

Public: `/login`, `/set-password`, `/self-order`, `/self-order/:tableId`,
`/self-order/track/:orderId`, `/self-order/payment/:orderId`.

Admin: `/admin` (dashboard), `staff`, `products`, `floors`, `payment-config`,
`session`, `reports`.

Waiter: `/waiter` (floor), `order`, `orders`.

Kitchen: `/kitchen` (queue).

Cashier: `/cashier` (pending), `history`.

All route pages are lazy-loaded with a shared `Suspense` fallback; layouts are
kept eager. This keeps the initial JavaScript payload small (the shell loads at
roughly 300 kB; heavy PDF/chart libraries are split into route-only chunks).

## Delivery phases

### Phase 1 — Foundations, data, and security (complete)

- npm workspace, Express + Prisma backend, Vite + React frontend.
- Full Prisma schema, migrations, seeds, branch scoping.
- JWT auth (access/refresh/invite/SSE tickets), role and session middleware,
  rate limiting, central `AppError` handling.
- Server-authoritative pricing and money helpers.

### Phase 2 — Workflows, realtime, and performance (complete)

- Orders API with role-gated status machine and item-level statuses.
- Payments (cash/card/UPI QR, demo confirmation, optional Razorpay webhook).
- SSE event bus and per-role subscriptions.
- React Query caching and request cancellation across role dashboards.
- Multi-branch admin branch switcher with remount-on-change.

### Phase 3 — UI and workflow refinement (complete)

- Dark warm-charcoal design system (`surface-*`, `ink-*`, caramel `brand`),
  WCAG-AA body text, consistent focus rings.
- Admin, waiter, kitchen, cashier, and guest screens fully built.
- Bills (PDF), reports/export, floor editor, staff invites, payment config.
- Responsive tablet/desktop layouts and loading/empty/error states.

### Phase 4 — Hardening and QA (complete)

- Replaced every frontend `any` with precise types or `unknown` plus the
  `getErrorMessage` helper; fixed all hook dependency and state-in-effect
  warnings. Frontend lint is clean.
- Added backend ESLint (flat config) and fixed all existing errors. Root
  `npm run lint` now covers both workspaces.
- Added backend unit tests with the Node built-in test runner (`tsx --test`):
  money math, order-number allocation, Zod validation, error mapping, and JWT
  behaviour. 61 tests, all passing.
- Code-split the frontend routes, removing the >500 kB initial-bundle warning.
- Rewrote this document and the README to match the shipped system.
- No CI/CD or GitHub Actions were added, per project scope.

## Verification

Run from the repository root:

```bash
npm run lint     # backend + frontend ESLint
npm test         # backend node:test suite
npm run build    # backend tsc + frontend tsc/vite production build
```

Backend-only helpers:

```bash
cd backend
npx prisma db push          # sync schema to the configured database
npx prisma db seed          # seed users/catalogue
npm run dev                 # API on PORT (default 4000)
```

Frontend-only:

```bash
cd frontend
npm run dev                 # Vite on 5173, proxies /api to :4000
npm run lint
npm run build
```

## Configuration

See `.env.example` for the full list. The important groups are:

- `DATABASE_URL` / `DIRECT_URL` — pooled and direct Postgres connections.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_SSE_SECRET` and expiry values.
- `PORT`, `FRONTEND_URL`, `NODE_ENV`.
- `SMTP_*` — optional; invite links fall back to console logging.
- `ADMIN_EMAILS`, `ADMIN_DEFAULT_PASSWORD` — seeded administrators.
- `DEMO_PAYMENTS_ENABLED` — explicit demo checkout switch (off in production
  unless set to `true`).
- `RAZORPAY_*` — optional real webhook verification.
- `UNSPLASH_ACCESS_KEY`, `UPLOAD_DIR`, `MAX_FILE_SIZE` - product images (Unsplash fallback for missing `imageUrl`).

## Demo accounts

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@cafepos.local` | `Admin@123` |
| Waiter | `waiter@cafepos.local` | `Staff@123` |
| Kitchen | `kitchen@cafepos.local` | `Staff@123` |
| Cashier | `cashier@cafepos.local` | `Staff@123` |

## Non-goals and constraints

- No GitHub Actions or hosted CI; verification is local scripts.
- Payments are demo-oriented by default. Real UPI settlement requires
  configuring Razorpay secrets and a publicly reachable webhook.
- Money remains stored as `Float` rupees; the rounding helpers are the
  guardrail. A future migration to integer paise would be a schema-wide change.
- The SQLite/local-dev path is not supported; PostgreSQL is required.
