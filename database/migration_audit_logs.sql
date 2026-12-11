-- ============================================================================
-- Idempotent Migration: audit_logs table
-- Only needed for existing databases created prior to audit_logs support.
-- Note: Re-import schema.sql or recreate triggers if upgrading an older DB.
-- ============================================================================

USE gst_billing;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  table_name VARCHAR(50) NOT NULL,
  record_id INT UNSIGNED NOT NULL,
  action ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
  old_values JSON NULL DEFAULT NULL,
  new_values JSON NULL DEFAULT NULL,
  changed_by INT UNSIGNED NULL DEFAULT NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_logs_table_record (table_name, record_id),
  KEY idx_audit_logs_changed_at (changed_at),
  KEY idx_audit_logs_changed_by (changed_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
