-- ============================================================================
-- Idempotent Migration: Add UPI ID, Logo, Bank Details, and Terms to business_settings
-- Works cleanly on both MariaDB 10.x and MySQL 8.x for existing databases.
-- ============================================================================

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'business_settings' AND COLUMN_NAME = 'upi_id'
);
SET @sql_stmt := IF(@col_exists = 0, 'ALTER TABLE business_settings ADD COLUMN upi_id VARCHAR(100) NULL DEFAULT NULL AFTER invoice_prefix', 'SELECT 1');
PREPARE s1 FROM @sql_stmt; EXECUTE s1; DEALLOCATE PREPARE s1;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'business_settings' AND COLUMN_NAME = 'logo'
);
SET @sql_stmt := IF(@col_exists = 0, 'ALTER TABLE business_settings ADD COLUMN logo MEDIUMTEXT NULL DEFAULT NULL AFTER upi_id', 'SELECT 1');
PREPARE s2 FROM @sql_stmt; EXECUTE s2; DEALLOCATE PREPARE s2;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'business_settings' AND COLUMN_NAME = 'bank_details'
);
SET @sql_stmt := IF(@col_exists = 0, 'ALTER TABLE business_settings ADD COLUMN bank_details VARCHAR(500) NULL DEFAULT NULL AFTER logo', 'SELECT 1');
PREPARE s3 FROM @sql_stmt; EXECUTE s3; DEALLOCATE PREPARE s3;

SET @col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'business_settings' AND COLUMN_NAME = 'terms_and_conditions'
);
SET @sql_stmt := IF(@col_exists = 0, 'ALTER TABLE business_settings ADD COLUMN terms_and_conditions TEXT NULL DEFAULT NULL AFTER bank_details', 'SELECT 1');
PREPARE s4 FROM @sql_stmt; EXECUTE s4; DEALLOCATE PREPARE s4;

UPDATE business_settings
   SET upi_id = COALESCE(upi_id, 'apextech@hdfcbank'),
       bank_details = COALESCE(bank_details, 'HDFC Bank, BKC Branch | A/c No: 50200012345678 | IFSC: HDFC0000060'),
       terms_and_conditions = COALESCE(terms_and_conditions, '1. Goods once sold will not be returned without a valid GST Credit Note.\n2. All disputes subject to Mumbai jurisdiction.')
 WHERE id = 1;
