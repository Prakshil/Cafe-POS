# Café POS — Frontend

React 19 + TypeScript + Vite frontend for the Café POS monorepo. See the
[root README](../README.md) for full setup and the
[architecture document](../implementation_plan.md) for system details.

## Commands

Run from this directory:

```bash
npm run dev      # Vite dev server on http://localhost:5173
npm run lint     # ESLint (flat config)
npm run build    # tsc -b + production build to dist/
npm run preview  # preview the production build
```

The dev server proxies `/api` requests to the backend at
`http://localhost:4000` (configured in `vite.config.ts`).

## Structure

```
src/
├── App.tsx         # lazy-loaded routes with Suspense
├── components/     # ui/ primitives, shared/ widgets, layout/ shells
├── hooks/          # useSSE and related hooks
├── lib/            # api client, query client, formatters, SSE, errors
├── pages/          # auth, admin, waiter, kitchen, cashier, public
├── store/          # Zustand stores (auth, branch, toast)
└── types/          # shared API/domain types
```

Role-based pages are code-split so heavy libraries (PDF export, charts) only
load on the routes that use them.
