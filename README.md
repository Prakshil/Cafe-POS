# ☕ Café POS

A production-grade, full-stack restaurant point-of-sale system for multi-branch
cafés, with role-based dashboards (Admin, Waiter, Kitchen, Cashier), a guest
self-order kiosk, realtime SSE updates, and cash/card/UPI payments.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19 + TypeScript + Vite 8 |
| Styling | Tailwind CSS 3.4 + CSS custom properties (dark theme) |
| State | Zustand (client) + TanStack React Query (server) |
| Animation | Framer Motion |
| Backend | Node.js + Express 4 + TypeScript |
| Database | Prisma 6 + PostgreSQL |
| Validation | Zod 4 |
| Auth | JWT (access 15m + refresh 7d httpOnly cookie) + short-lived SSE ticket |
| Realtime | Server-Sent Events (SSE) |
| Payments | Cash · Card · UPI QR (demo confirmation or Razorpay webhook) |

## Quick Start

### Prerequisites

- Node.js 20+ (22 LTS recommended)
- PostgreSQL 14+
- npm 10+

### Setup

```bash
# 1. Clone and install
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env: DATABASE_URL, DIRECT_URL, JWT secrets
# Prisma CLI runs from backend/, so keep a copy there too:
cp .env backend/.env

# 3. Sync schema and seed data
cd backend
npx prisma db push
npx prisma db seed
cd ..

# 4. Run both dev servers
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:4000

> The Vite dev server proxies `/api` to the backend on port 4000. If you change
> `PORT`, update `frontend/vite.config.ts` to match.

### Default Login

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@cafepos.local` | `Admin@123` |
| Waiter | `waiter@cafepos.local` | `Staff@123` |
| Kitchen | `kitchen@cafepos.local` | `Staff@123` |
| Cashier | `cashier@cafepos.local` | `Staff@123` |

## Scripts

From the repository root:

```bash
npm run dev          # backend + frontend together
npm run lint         # ESLint for backend and frontend
npm test             # backend unit tests (node:test via tsx)
npm run build        # backend tsc + frontend production build
npm run dev:backend  # backend only
npm run dev:frontend # frontend only
```

Backend database helpers:

```bash
cd backend
npm run db:seed           # seed users and catalogue
npm run db:seed-users     # seed/re-seed demo users
npm run db:seed-products  # add sample products
npm run db:seed-history   # generate historical orders for reports
npm run db:studio         # open Prisma Studio
```

## Project Structure

```
Cafe-POS/
├── backend/
│   ├── prisma/           # Schema, seeds, generated client
│   ├── src/
│   │   ├── lib/          # Prisma, JWT, money, pricing, validation, errors
│   │   ├── middleware/    # Auth, roles, session gate, rate limit, logging
│   │   ├── routes/       # Auth, admin, session, products, floors, orders, payments, reports, self-order
│   │   ├── services/     # SSE, payments, sessions, email, payment config
│   │   └── types/        # Express Request augmentation
│   └── src/**/*.test.ts  # backend unit tests (node:test)
├── frontend/
│   └── src/
│       ├── components/   # ui primitives, shared widgets, layouts
│       ├── hooks/        # useSSE and related hooks
│       ├── lib/          # API client, query client, formatters, SSE, errors
│       ├── pages/        # auth, admin, waiter, kitchen, cashier, public
│       ├── store/        # Zustand stores
│       └── types/        # Shared TypeScript types
└── package.json          # npm workspace root
```

## Roles & Access

| Role | Access |
|------|--------|
| **Admin** | Branches, staff invites, catalogue, floors/tables, payment settings, POS sessions, reports |
| **Waiter** | Floor view, order creation with variants/toppings, status updates, payment initiation |
| **Kitchen** | Live order queue, item/order status updates |
| **Cashier** | Pending payment confirmation, cash tendering/change, payment history |

Admin and branch-scoped dashboards send `X-Branch-Id`; the backend verifies the
user belongs to the selected branch.

## How it works

- **Orders** follow `CREATED → SENT → PENDING → COOKING → READY → SERVED →
  PAYMENT_PENDING → PAID` (or `CANCELLED`), with server-side role checks.
- **Money** is stored as rupees in `Float` columns; all arithmetic rounds to
  paise through `backend/src/lib/money.ts`. The server reprices every order from
  the catalogue.
- **Payments**: cash/card create a pending payment for the cashier; UPI shows a
  QR and confirms via demo mode or a verified Razorpay webhook.
- **Realtime**: the SSE bus filters events by branch/role and keeps every
  dashboard in sync.
- **Guest flow**: `/self-order` provides a per-table kiosk and token-scoped
  status/payment pages.

See [`implementation_plan.md`](./implementation_plan.md) for the architecture,
data model, delivery phases, and Phase 4 verification details.

## Configuration

All runtime configuration lives in `.env` (see `.env.example`). Highlights:

- `DATABASE_URL` / `DIRECT_URL` — runtime (pooled) and direct Postgres URLs.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_SSE_SECRET`.
- `DEMO_PAYMENTS_ENABLED` — enables demo UPI checkout; defaults to on outside
  production unless explicitly set.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` — optional
  real webhook verification.
- `SMTP_*` — optional; invites fall back to logging the link in the console.

## Verification

```bash
npm run lint
npm test
npm run build
```

No hosted CI is configured; these local commands are the quality gate.
