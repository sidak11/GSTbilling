-- ============================================================================
-- Staff Management Migration (gst_billing)
-- Compatible with XAMPP MariaDB 10.11+ / MySQL 8+
-- Adds phone, nullable email support, and created_by FK on `users`,
-- backfills existing rows, and creates v_staff_summary & v_staff_sales_log.
-- ============================================================================

USE gst_billing;

-- 1. Extend `users` table for staff management (idempotent across MariaDB 10.x & MySQL 8.x)
SET @col_full_name := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'users'
     AND COLUMN_NAME = 'full_name'
);
SET @sql_full_name := IF(
  @col_full_name = 0,
  "ALTER TABLE users ADD COLUMN full_name VARCHAR(100) NOT NULL DEFAULT '' AFTER username",
  'SELECT "users.full_name already exists" AS info'
);
PREPARE stmt_col FROM @sql_full_name;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

ALTER TABLE users
  MODIFY COLUMN email VARCHAR(150) NULL DEFAULT NULL;

SET @col_phone := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'users'
     AND COLUMN_NAME = 'phone'
);
SET @sql_phone := IF(
  @col_phone = 0,
  'ALTER TABLE users ADD COLUMN phone VARCHAR(15) NULL DEFAULT NULL AFTER email',
  'SELECT "users.phone already exists" AS info'
);
PREPARE stmt_col FROM @sql_phone;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

SET @col_is_active := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'users'
     AND COLUMN_NAME = 'is_active'
);
SET @sql_is_active := IF(
  @col_is_active = 0,
  'ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER role',
  'SELECT "users.is_active already exists" AS info'
);
PREPARE stmt_col FROM @sql_is_active;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

SET @col_created_by := (
  SELECT COUNT(*)
    FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME = 'users'
     AND COLUMN_NAME = 'created_by'
);
SET @sql_created_by := IF(
  @col_created_by = 0,
  'ALTER TABLE users ADD COLUMN created_by INT UNSIGNED NULL DEFAULT NULL AFTER is_active',
  'SELECT "users.created_by already exists" AS info'
);
PREPARE stmt_col FROM @sql_created_by;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

-- Add foreign key fk_users_created_by -> users(id) if not already present
SET @fk_exists := (
  SELECT COUNT(*)
    FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE()
     AND TABLE_NAME = 'users'
     AND CONSTRAINT_NAME = 'fk_users_created_by'
     AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);

SET @fk_sql := IF(
  @fk_exists = 0,
  'ALTER TABLE users ADD CONSTRAINT fk_users_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE',
  'SELECT "fk_users_created_by already exists" AS info'
);

PREPARE stmt_fk FROM @fk_sql;
EXECUTE stmt_fk;
DEALLOCATE PREPARE stmt_fk;

-- 2. Backfill full_name and created_by for existing cashier users
UPDATE users
   SET full_name = username
 WHERE full_name = '';

SET @admin_user_id := (
  SELECT id
    FROM users
   WHERE role = 'admin'
   ORDER BY id ASC
   LIMIT 1
);

UPDATE users
   SET created_by = @admin_user_id
 WHERE role = 'cashier'
   AND created_by IS NULL
   AND @admin_user_id IS NOT NULL;

-- 3. View: v_staff_summary (one row per cashier user, including zero-sales staff)
CREATE OR REPLACE VIEW v_staff_summary AS
SELECT
  u.id AS user_id,
  u.full_name,
  u.username,
  u.phone,
  u.email,
  u.is_active,
  u.created_at,
  u.created_by,
  COUNT(i.id) AS total_invoices,
  COALESCE(ROUND(SUM(i.total_amount), 2), 0.00) AS total_sales,
  MAX(i.invoice_date) AS last_sale_date
FROM users u
LEFT JOIN invoices i
       ON i.created_by = u.id
      AND i.status <> 'CANCELLED'
WHERE u.role = 'cashier'
GROUP BY
  u.id,
  u.full_name,
  u.username,
  u.phone,
  u.email,
  u.is_active,
  u.created_at,
  u.created_by;

-- 4. View: v_staff_sales_log (one row per invoice item, including cancelled invoices)
CREATE OR REPLACE VIEW v_staff_sales_log AS
SELECT
  i.id AS invoice_id,
  i.invoice_number AS invoice_no,
  i.invoice_date,
  i.status,
  u.id AS user_id,
  u.full_name AS staff_full_name,
  c.id AS customer_id,
  c.name AS customer_name,
  p.name AS product_name,
  ii.quantity,
  ii.line_total,
  i.total_amount AS grand_total
FROM invoice_items ii
INNER JOIN invoices i ON i.id = ii.invoice_id
INNER JOIN products p ON p.id = ii.product_id
INNER JOIN customers c ON c.id = i.customer_id
INNER JOIN users u ON u.id = i.created_by;
