# 🗄️ PostgreSQL & Supabase Database Infrastructure Guide

> **Document ID:** `SOFIYA-DB-011`  
> **Topic:** Schema Migrations • Connection Pooling • Row-Level Locking • RLS • Backups  
> **Engine:** Supabase PostgreSQL 15+

---

## 🧭 1. PostgreSQL Architecture & Connection Pooling

Every direct PostgreSQL connection spawns an operating system process on the database server requiring 5–10MB of RAM. When hundreds of mobile apps and serverless API functions connect simultaneously, direct connections quickly exhaust RAM and hit `max_connections` limits.

```mermaid
flowchart LR
    AppInstances["100+ API / Mobile Clients<br/>(Short-lived HTTP requests)"] 
    -->|"Port 6543<br/>Transaction Pooling"| PgBouncer["PgBouncer Pooler<br/>Holds connections open"]
    PgBouncer -->|"20 Reusable Persistent Sockets<br/>Port 5432"| Postgres["PostgreSQL Engine<br/>RAM protected, high throughput"]
```

### Session Pooling vs. Transaction Pooling:
- **Direct / Session Pooling (Port 5432):** The client reserves a dedicated database backend process for its entire lifetime. Used **only for database migrations**.
- **Transaction Pooling (Port 6543):** A database connection is borrowed from the pool only for the duration of a single SQL transaction and immediately returned to serve another client. **Used for all API runtime queries.**

---

## 📜 2. Migration Management with Supabase CLI

Schema changes must be version-controlled in source code, never applied manually through a web dashboard UI.

```bash
# 1. Start the local Supabase container stack (Docker required)
pnpm exec supabase start

# 2. Check local API keys, DB URL, and web studio port
pnpm exec supabase status

# 3. Create a new timestamped migration file
pnpm exec supabase migration new create_inventory_ledger

# 4. Apply all pending migrations to the local database
pnpm exec supabase db reset
```

---

## ⚡ 3. Concurrency Protection: Row-Level Locking (`FOR UPDATE`)

In high-concurrency commerce, two customers may click "Buy" on the last remaining bangle set at the exact same millisecond:

```sql
-- How atomic stock deduction works inside a transaction:
BEGIN;

-- 1. Lock the specific variant row. Any other concurrent transaction attempting
-- to select this row FOR UPDATE will sleep until this transaction commits or rolls back.
SELECT quantity_on_hand 
FROM public.inventory_balances 
WHERE variant_id = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d'
FOR UPDATE;

-- 2. Verify stock in application service layer:
-- If quantity_on_hand < requested_quantity, RAISE EXCEPTION or ROLLBACK.

-- 3. Safely decrement stock:
UPDATE public.inventory_balances
SET quantity_on_hand = quantity_on_hand - 1,
    updated_at = now()
WHERE variant_id = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

-- 4. Record audit ledger entry:
INSERT INTO public.inventory_movements (
  variant_id, movement_type, quantity_delta, reference_type, reference_id, performed_by
) VALUES (
  '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d', 'sale', -1, 'sale', 'e3b0c442...', 'a1b2c3d4...'
);

COMMIT;
```

---

## 💾 4. Automated Backup & Disaster Recovery

A single daily bash/powershell script protects company data from catastrophic hardware failure:

```bash
#!/bin/bash
# scripts/backup-database.sh
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="./backups"
BACKUP_FILE="${BACKUP_DIR}/sofiya_backup_${TIMESTAMP}.sql.gz"

mkdir -p ${BACKUP_DIR}

echo "Starting PostgreSQL backup to ${BACKUP_FILE}..."
pg_dump -h localhost -p 5432 -U postgres -d sofiya_db | gzip > ${BACKUP_FILE}

echo "Backup complete! File size: $(du -h ${BACKUP_FILE} | cut -f1)"

# Keep only the last 7 days of backups locally:
find ${BACKUP_DIR} -name "sofiya_backup_*.sql.gz" -mtime +7 -delete
```
