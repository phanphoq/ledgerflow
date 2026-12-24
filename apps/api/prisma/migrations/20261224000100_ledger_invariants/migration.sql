-- =============================================================================
-- LedgerFlow Financial Invariants Migration (Apply AFTER initial Prisma migrate)
-- Usage:
--   When you run your first `prisma migrate dev --name init`, create a second
--   SQL-only migration (`prisma migrate dev --create-only --name ledger_invariants`)
--   and copy this SQL into its `migration.sql`, then run `prisma migrate deploy`.
-- =============================================================================

-- 1. Value-level CHECK constraints
ALTER TABLE journal_lines
  ADD CONSTRAINT chk_journal_lines_positive_amount
  CHECK (amount_minor > 0);

ALTER TABLE bank_statement_lines
  ADD CONSTRAINT chk_statement_lines_nonzero_amount
  CHECK (amount_minor <> 0);

ALTER TABLE budgets
  ADD CONSTRAINT chk_budgets_positive_limit
  CHECK (limit_amount_minor > 0);

ALTER TABLE budgets
  ADD CONSTRAINT chk_budgets_valid_threshold
  CHECK (alert_threshold_pct BETWEEN 1 AND 100);

ALTER TABLE reconciliation_matches
  ADD CONSTRAINT chk_match_confidence_range
  CHECK (confidence >= 0 AND confidence <= 100);

-- 2. Reusable balance & tenant-consistency validator for a journal entry
CREATE OR REPLACE FUNCTION assert_journal_entry_balanced(p_entry_id UUID)
RETURNS VOID AS $$
DECLARE
  v_entry RECORD;
  v_line_count INT;
  v_net_balance NUMERIC;
  v_mismatch_count INT;
BEGIN
  SELECT id, workspace_id, currency, status
  INTO v_entry
  FROM journal_entries
  WHERE id = p_entry_id;

  IF NOT FOUND OR v_entry.status = 'DRAFT' THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(
      CASE WHEN direction = 'DEBIT' THEN amount_minor::NUMERIC
           ELSE -amount_minor::NUMERIC
      END
    ), 0)
  INTO v_line_count, v_net_balance
  FROM journal_lines
  WHERE entry_id = p_entry_id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Journal entry % must contain at least 2 lines before posting (found %)',
      p_entry_id, v_line_count;
  END IF;

  IF v_net_balance <> 0 THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced: SUM(DEBIT) - SUM(CREDIT) = %',
      p_entry_id, v_net_balance;
  END IF;

  SELECT COUNT(*)
  INTO v_mismatch_count
  FROM journal_lines jl
  JOIN accounts a ON a.id = jl.account_id
  WHERE jl.entry_id = p_entry_id
    AND (
      a.workspace_id <> v_entry.workspace_id
      OR jl.currency <> v_entry.currency
      OR a.currency <> v_entry.currency
    );

  IF v_mismatch_count > 0 THEN
    RAISE EXCEPTION 'Journal entry % contains lines with mismatched workspace or currency',
      p_entry_id;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- 3. Deferred constraint trigger catches direct INSERT with status = 'POSTED'
CREATE OR REPLACE FUNCTION trg_verify_balanced_entry_deferred()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status IN ('POSTED', 'REVERSED') THEN
    PERFORM assert_journal_entry_balanced(NEW.id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ct_journal_entries_balanced ON journal_entries;
CREATE CONSTRAINT TRIGGER ct_journal_entries_balanced
  AFTER INSERT OR UPDATE OF status ON journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION trg_verify_balanced_entry_deferred();

-- 4. Immutability trigger on journal_entries
-- Allowed lifecycle transitions:
--   DRAFT   -> DRAFT | POSTED
--   POSTED  -> REVERSED (only status & updated_at may change)
--   REVERSED -> (no updates allowed)
CREATE OR REPLACE FUNCTION trg_guard_journal_entry_immutability()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('POSTED', 'REVERSED') THEN
      RAISE EXCEPTION 'Cannot delete % journal entry %; create a reversal entry instead',
        OLD.status, OLD.id;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'DRAFT' AND NEW.status = 'POSTED' THEN
    IF NEW.posted_at IS NULL THEN
      NEW.posted_at := NOW();
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'POSTED' THEN
    IF NEW.status = 'REVERSED'
       AND NEW.workspace_id = OLD.workspace_id
       AND NEW.entry_number = OLD.entry_number
       AND NEW.entry_date = OLD.entry_date
       AND NEW.description = OLD.description
       AND NEW.reference_code IS NOT DISTINCT FROM OLD.reference_code
       AND NEW.currency = OLD.currency
       AND NEW.reversal_of_id IS NOT DISTINCT FROM OLD.reversal_of_id
       AND NEW.created_by_id = OLD.created_by_id
       AND NEW.posted_at IS NOT DISTINCT FROM OLD.posted_at
    THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Posted journal entry % is immutable; only transition to REVERSED is permitted',
      OLD.id;
  END IF;

  IF OLD.status = 'REVERSED' THEN
    RAISE EXCEPTION 'Reversed journal entry % is immutable', OLD.id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tg_journal_entries_immutable ON journal_entries;
CREATE TRIGGER tg_journal_entries_immutable
  BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW
  EXECUTE FUNCTION trg_guard_journal_entry_immutability();

-- 5. Immutability trigger on journal_lines (only DRAFT entries accept mutations)
CREATE OR REPLACE FUNCTION trg_guard_journal_line_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT;
  v_entry_id UUID;
BEGIN
  v_entry_id := COALESCE(NEW.entry_id, OLD.entry_id);

  SELECT status::TEXT INTO v_status
  FROM journal_entries
  WHERE id = v_entry_id;

  IF v_status IN ('POSTED', 'REVERSED') THEN
    RAISE EXCEPTION 'Cannot % lines of % journal entry %',
      TG_OP, v_status, v_entry_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tg_journal_lines_immutable ON journal_lines;
CREATE TRIGGER tg_journal_lines_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON journal_lines
  FOR EACH ROW
  EXECUTE FUNCTION trg_guard_journal_line_immutability();
