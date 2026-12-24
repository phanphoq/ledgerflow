-- LedgerFlow local PostgreSQL bootstrap
-- Runs once when the empty Docker volume is first initialized.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";
