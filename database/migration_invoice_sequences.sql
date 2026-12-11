-- ============================================================================
-- Idempotent Migration: invoice_sequences table for FY invoice numbering
-- Only needed for existing databases created prior to invoice_sequences.
-- ============================================================================

USE gst_billing;

CREATE TABLE IF NOT EXISTS invoice_sequences (
  prefix VARCHAR(20) NOT NULL,
  fy VARCHAR(7) NOT NULL,
  last_no INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, fy)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed missing sequence rows from existing invoices without overwriting higher counters
INSERT INTO invoice_sequences (prefix, fy, last_no)
SELECT
  COALESCE((SELECT TRIM(invoice_prefix) FROM business_settings ORDER BY id ASC LIMIT 1), 'INV') AS prefix,
  CONCAT(
    CASE WHEN MONTH(invoice_date) >= 4 THEN YEAR(invoice_date) ELSE YEAR(invoice_date) - 1 END,
    '-',
    LPAD((CASE WHEN MONTH(invoice_date) >= 4 THEN YEAR(invoice_date) + 1 ELSE YEAR(invoice_date) END) % 100, 2, '0')
  ) AS fy,
  COUNT(*) AS last_no
FROM invoices
GROUP BY fy
ON DUPLICATE KEY UPDATE last_no = GREATEST(invoice_sequences.last_no, VALUES(last_no));
