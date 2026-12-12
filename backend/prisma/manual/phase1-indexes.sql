-- Phase 1 performance indexes
-- ---------------------------------------------------------------------------
-- These indexes exist in prisma/schema.prisma but there is no migrations
-- directory in this repo, so they are not applied automatically yet.
--
-- Apply once against the direct (non-pooled) database URL:
--   psql "$DIRECT_URL" -f prisma/manual/phase1-indexes.sql
-- or paste the statements into the Neon/Supabase SQL editor.
--
-- The statements are idempotent: IF NOT EXISTS means re-running is safe, and a
-- later `prisma db push` / `prisma migrate` will recognise the same index names
-- (Prisma's default `<Model>_<columns>_idx` convention) and no-op.
--
-- Tables are small in a demo deployment, so blocking CREATE INDEX is fine. On a
-- large production table, replace each statement with
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS ...
-- and run them one at a time outside a transaction.
-- ---------------------------------------------------------------------------

-- PosSession: active-session lookups per branch + session history ordering
CREATE INDEX IF NOT EXISTS "PosSession_branchId_isActive_idx" ON "PosSession" ("branchId", "isActive");
CREATE INDEX IF NOT EXISTS "PosSession_openedAt_idx" ON "PosSession" ("openedAt");

-- Floor: floors per branch
CREATE INDEX IF NOT EXISTS "Floor_branchId_idx" ON "Floor" ("branchId");

-- Order: branch dashboards, table occupancy, session/waiter history, status
CREATE INDEX IF NOT EXISTS "Order_branchId_status_createdAt_idx" ON "Order" ("branchId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_tableId_status_idx" ON "Order" ("tableId", "status");
CREATE INDEX IF NOT EXISTS "Order_sessionId_idx" ON "Order" ("sessionId");
CREATE INDEX IF NOT EXISTS "Order_waiterId_idx" ON "Order" ("waiterId");
CREATE INDEX IF NOT EXISTS "Order_status_idx" ON "Order" ("status");

-- OrderItem: kitchen queue transitions + product history
CREATE INDEX IF NOT EXISTS "OrderItem_orderId_itemStatus_idx" ON "OrderItem" ("orderId", "itemStatus");
CREATE INDEX IF NOT EXISTS "OrderItem_productId_idx" ON "OrderItem" ("productId");

-- Payment: pending/history lists + cashier confirmation lookups
CREATE INDEX IF NOT EXISTS "Payment_status_createdAt_idx" ON "Payment" ("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Payment_confirmedById_idx" ON "Payment" ("confirmedById");

-- Product: active menu listing, optionally filtered by category
CREATE INDEX IF NOT EXISTS "Product_isActive_categoryId_idx" ON "Product" ("isActive", "categoryId");
