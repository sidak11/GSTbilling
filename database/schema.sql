-- ============================================================================
-- GST Billing & Inventory Management System - Database Schema
-- Compatible with MySQL 8.x and MariaDB 10.x (XAMPP default: MariaDB 10.11)
-- Target database configured in backend/.env: DB_NAME=gst_billing
-- ============================================================================

CREATE DATABASE IF NOT EXISTS gst_billing
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gst_billing;

-- Drop views and tables in reverse dependency order for clean re-imports
DROP VIEW IF EXISTS v_input_tax_credit;
DROP VIEW IF EXISTS v_staff_sales_log;
DROP VIEW IF EXISTS v_staff_summary;
DROP VIEW IF EXISTS v_monthly_gst;
DROP VIEW IF EXISTS v_outstanding;
DROP VIEW IF EXISTS v_low_stock;
DROP VIEW IF EXISTS v_low_stock_products;
DROP VIEW IF EXISTS v_gst_monthly_summary;
DROP VIEW IF EXISTS v_invoice_summary;

DROP TABLE IF EXISTS supplier_payments;
DROP TABLE IF EXISTS purchase_items;
DROP TABLE IF EXISTS purchases;
DROP TABLE IF EXISTS suppliers;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS credit_note_items;
DROP TABLE IF EXISTS credit_notes;
DROP TABLE IF EXISTS invoice_sequences;
DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS invoice_items;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS business_settings;
DROP TABLE IF EXISTS users;

-- ============================================================================
-- 1. USERS (Authentication & Role-Based Access via bcrypt + JWT)
-- ============================================================================
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(80) NOT NULL,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NULL DEFAULT NULL,
  phone VARCHAR(15) NULL DEFAULT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT UNSIGNED NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_active (role, is_active),
  KEY idx_users_created_by (created_by),
  CONSTRAINT fk_users_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 2. BUSINESS SETTINGS (Seller Profile for GSTIN, Place of Supply & PDFKit)
-- ============================================================================
CREATE TABLE business_settings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  business_name VARCHAR(150) NOT NULL,
  gstin VARCHAR(15) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  state_code CHAR(2) NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150) NOT NULL,
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  upi_id VARCHAR(100) NULL DEFAULT NULL,
  logo MEDIUMTEXT NULL DEFAULT NULL,
  bank_details VARCHAR(500) NULL DEFAULT NULL,
  terms_and_conditions TEXT NULL DEFAULT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_business_gstin (gstin)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 3. CUSTOMERS (B2B with GSTIN & B2C without GSTIN)
-- ============================================================================
CREATE TABLE customers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  company_name VARCHAR(150) NULL DEFAULT NULL,
  gstin VARCHAR(15) NULL DEFAULT NULL,
  email VARCHAR(150) NULL DEFAULT NULL,
  phone VARCHAR(20) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  state_code CHAR(2) NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customers_gstin (gstin),
  KEY idx_customers_name (name),
  KEY idx_customers_phone (phone),
  KEY idx_customers_state_code (state_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 4. CATEGORIES (Product Grouping for Inventory & Analytics)
-- ============================================================================
CREATE TABLE categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. PRODUCTS (Inventory Items with HSN Code & GST Rate)
-- ============================================================================
CREATE TABLE products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  sku VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  hsn_code VARCHAR(8) NOT NULL,
  unit VARCHAR(20) NOT NULL DEFAULT 'PCS',
  purchase_price DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  selling_price DECIMAL(12,2) NOT NULL,
  gst_rate DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  stock_qty INT NOT NULL DEFAULT 0,
  reorder_level INT NOT NULL DEFAULT 10,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_sku (sku),
  KEY idx_products_category (category_id),
  KEY idx_products_name (name),
  KEY idx_products_hsn (hsn_code),
  KEY idx_products_stock_reorder (stock_qty, reorder_level),
  CONSTRAINT fk_products_category
    FOREIGN KEY (category_id) REFERENCES categories(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_products_non_negative_stock CHECK (stock_qty >= 0),
  CONSTRAINT chk_products_gst_rate CHECK (gst_rate >= 0.00 AND gst_rate <= 28.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 6. INVOICES (Header Totals, GST Breakdown & Payment Status)
-- ============================================================================
CREATE TABLE invoices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_number VARCHAR(30) NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE NULL DEFAULT NULL,
  supply_type ENUM('INTRA_STATE', 'INTER_STATE') NOT NULL DEFAULT 'INTRA_STATE',
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_tax DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'UNPAID',
  notes VARCHAR(500) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoices_number (invoice_number),
  KEY idx_invoices_customer (customer_id),
  KEY idx_invoices_created_by (created_by),
  KEY idx_invoices_date (invoice_date),
  KEY idx_invoices_status (status),
  CONSTRAINT fk_invoices_customer
    FOREIGN KEY (customer_id) REFERENCES customers(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_invoices_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 7. INVOICE ITEMS (Line Items with CGST / SGST / IGST Split)
-- ============================================================================
CREATE TABLE invoice_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(12,2) NOT NULL,
  discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  gst_rate DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  taxable_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_invoice_items_invoice (invoice_id),
  KEY idx_invoice_items_product (product_id),
  CONSTRAINT fk_invoice_items_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_invoice_items_product
    FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_invoice_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 8. PAYMENTS (Installments / Receipts Against Invoices)
-- ============================================================================
CREATE TABLE payments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_id INT UNSIGNED NOT NULL,
  payment_date DATE NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  payment_method ENUM('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE') NOT NULL DEFAULT 'UPI',
  reference_number VARCHAR(100) NULL DEFAULT NULL,
  notes VARCHAR(255) NULL DEFAULT NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_payments_invoice (invoice_id),
  KEY idx_payments_date (payment_date),
  KEY idx_payments_method (payment_method),
  KEY idx_payments_recorded_by (recorded_by),
  CONSTRAINT fk_payments_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_payments_recorded_by
    FOREIGN KEY (recorded_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_payments_amount CHECK (amount > 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 9. STOCK MOVEMENTS (Inventory Audit Ledger)
-- ============================================================================
CREATE TABLE stock_movements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id INT UNSIGNED NOT NULL,
  change_qty INT NOT NULL,
  movement_type ENUM('OPENING', 'PURCHASE', 'SALE', 'RETURN', 'ADJUSTMENT') NOT NULL,
  reference_type VARCHAR(30) NULL DEFAULT NULL,
  reference_id INT UNSIGNED NULL DEFAULT NULL,
  notes VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stock_movements_product (product_id),
  KEY idx_stock_movements_type (movement_type),
  KEY idx_stock_movements_ref (reference_type, reference_id),
  CONSTRAINT fk_stock_movements_product
    FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 10. INVOICE SEQUENCES (Concurrency-Safe Indian FY Invoice Numbering)
-- ============================================================================
CREATE TABLE invoice_sequences (
  prefix VARCHAR(20) NOT NULL,
  fy VARCHAR(7) NOT NULL,
  last_no INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, fy)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 11. CREDIT NOTES (GST Sales Returns / Post-Supply Adjustments)
-- ============================================================================
CREATE TABLE credit_notes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  credit_note_number VARCHAR(30) NOT NULL,
  invoice_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  note_date DATE NOT NULL,
  reason VARCHAR(255) NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_tax DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_credit_notes_number (credit_note_number),
  KEY idx_credit_notes_invoice (invoice_id),
  KEY idx_credit_notes_customer (customer_id),
  KEY idx_credit_notes_created_by (created_by),
  KEY idx_credit_notes_date (note_date),
  CONSTRAINT fk_credit_notes_invoice
    FOREIGN KEY (invoice_id) REFERENCES invoices(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_credit_notes_customer
    FOREIGN KEY (customer_id) REFERENCES customers(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_credit_notes_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 12. CREDIT NOTE ITEMS (Returned Line Items Tied to Original Invoice Lines)
-- ============================================================================
CREATE TABLE credit_note_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  credit_note_id INT UNSIGNED NOT NULL,
  invoice_item_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity INT NOT NULL,
  taxable_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (id),
  KEY idx_credit_note_items_cn (credit_note_id),
  KEY idx_credit_note_items_inv_item (invoice_item_id),
  KEY idx_credit_note_items_product (product_id),
  CONSTRAINT fk_credit_note_items_cn
    FOREIGN KEY (credit_note_id) REFERENCES credit_notes(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_credit_note_items_inv_item
    FOREIGN KEY (invoice_item_id) REFERENCES invoice_items(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_credit_note_items_product
    FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_credit_note_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 13. AUDIT LOGS (Automatic Trigger-Driven Change Trail)
-- ============================================================================
CREATE TABLE audit_logs (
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

-- ============================================================================
-- 14. SUPPLIERS (Vendors for GST Purchases & Input Tax Credit)
-- ============================================================================
CREATE TABLE suppliers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  gstin VARCHAR(15) NULL DEFAULT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(150) NULL DEFAULT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  state_code CHAR(2) NOT NULL,
  pincode VARCHAR(10) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_suppliers_gstin (gstin),
  KEY idx_suppliers_name (name),
  KEY idx_suppliers_phone (phone),
  KEY idx_suppliers_state_code (state_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 15. PURCHASES (Inward GST Purchase Bills)
-- ============================================================================
CREATE TABLE purchases (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_number VARCHAR(30) NOT NULL,
  supplier_id INT UNSIGNED NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  purchase_date DATE NOT NULL,
  supplier_invoice_no VARCHAR(50) NULL DEFAULT NULL,
  supply_type ENUM('INTRA_STATE', 'INTER_STATE') NOT NULL DEFAULT 'INTRA_STATE',
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_tax DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status ENUM('UNPAID', 'PARTIAL', 'PAID') NOT NULL DEFAULT 'UNPAID',
  notes VARCHAR(500) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_purchases_number (purchase_number),
  KEY idx_purchases_supplier (supplier_id),
  KEY idx_purchases_created_by (created_by),
  KEY idx_purchases_date (purchase_date),
  KEY idx_purchases_status (status),
  CONSTRAINT fk_purchases_supplier
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_purchases_created_by
    FOREIGN KEY (created_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 16. PURCHASE ITEMS (Inward Line Items with Input GST Breakdown)
-- ============================================================================
CREATE TABLE purchase_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  quantity INT NOT NULL,
  unit_cost DECIMAL(12,2) NOT NULL,
  gst_rate DECIMAL(5,2) NOT NULL DEFAULT 18.00,
  taxable_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  line_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_purchase_items_purchase (purchase_id),
  KEY idx_purchase_items_product (product_id),
  CONSTRAINT fk_purchase_items_purchase
    FOREIGN KEY (purchase_id) REFERENCES purchases(id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_purchase_items_product
    FOREIGN KEY (product_id) REFERENCES products(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_purchase_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 17. SUPPLIER PAYMENTS (Payments Made Against Purchases)
-- ============================================================================
CREATE TABLE supplier_payments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_id INT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  payment_date DATE NOT NULL,
  payment_method ENUM('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE') NOT NULL DEFAULT 'BANK_TRANSFER',
  reference_number VARCHAR(100) NULL DEFAULT NULL,
  notes VARCHAR(255) NULL DEFAULT NULL,
  recorded_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_supplier_payments_purchase (purchase_id),
  KEY idx_supplier_payments_date (payment_date),
  KEY idx_supplier_payments_recorded_by (recorded_by),
  CONSTRAINT fk_supplier_payments_purchase
    FOREIGN KEY (purchase_id) REFERENCES purchases(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_supplier_payments_recorded_by
    FOREIGN KEY (recorded_by) REFERENCES users(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_supplier_payments_amount CHECK (amount > 0.00)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- TRIGGERS: STOCK MANAGEMENT, LINE GST CALCULATION & PAYMENT STATUS SYNC
-- ============================================================================
DELIMITER //

-- Validate stock & compute GST/line totals before inserting an invoice item
CREATE TRIGGER trg_invoice_items_before_insert
BEFORE INSERT ON invoice_items
FOR EACH ROW
BEGIN
  DECLARE v_stock INT DEFAULT 0;
  DECLARE v_supply_type ENUM('INTRA_STATE', 'INTER_STATE');
  DECLARE v_inv_status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');

  IF NEW.quantity <= 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Quantity must be greater than zero';
  END IF;

  SELECT supply_type, status
    INTO v_supply_type, v_inv_status
    FROM invoices
   WHERE id = NEW.invoice_id;

  IF v_inv_status = 'CANCELLED' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Cannot add items to a cancelled invoice';
  END IF;

  SELECT stock_qty
    INTO v_stock
    FROM products
   WHERE id = NEW.product_id
   FOR UPDATE;

  IF v_stock < NEW.quantity THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Insufficient stock';
  END IF;

  -- Auto-calculate taxable amount & GST split when omitted (left at 0.00)
  IF NEW.taxable_amount = 0.00 THEN
    SET NEW.taxable_amount = ROUND((NEW.quantity * NEW.unit_price) - NEW.discount_amount, 2);
  END IF;

  IF NEW.cgst_amount = 0.00 AND NEW.sgst_amount = 0.00 AND NEW.igst_amount = 0.00 AND NEW.gst_rate > 0.00 THEN
    IF v_supply_type = 'INTRA_STATE' THEN
      SET NEW.cgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
      SET NEW.sgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
      SET NEW.igst_amount = 0.00;
    ELSE
      SET NEW.cgst_amount = 0.00;
      SET NEW.sgst_amount = 0.00;
      SET NEW.igst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 100.00), 2);
    END IF;
  END IF;

  IF NEW.line_total = 0.00 THEN
    SET NEW.line_total = ROUND(NEW.taxable_amount + NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount, 2);
  END IF;
END //

-- Deduct product stock, log movement & sync invoice header totals after item insert
CREATE TRIGGER trg_invoice_items_after_insert
AFTER INSERT ON invoice_items
FOR EACH ROW
BEGIN
  DECLARE v_subtotal DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_tax DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  UPDATE products
     SET stock_qty = stock_qty - NEW.quantity
   WHERE id = NEW.product_id;

  INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
  VALUES (NEW.product_id, -NEW.quantity, 'SALE', 'INVOICE', NEW.invoice_id, CONCAT('Sold via invoice item #', NEW.id));

  SELECT COALESCE(SUM(taxable_amount), 0.00),
         COALESCE(SUM(cgst_amount), 0.00),
         COALESCE(SUM(sgst_amount), 0.00),
         COALESCE(SUM(igst_amount), 0.00)
    INTO v_subtotal, v_cgst, v_sgst, v_igst
    FROM invoice_items
   WHERE invoice_id = NEW.invoice_id;

  SELECT paid_amount
    INTO v_paid
    FROM invoices
   WHERE id = NEW.invoice_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = ROUND(v_subtotal + v_tax, 2);

  UPDATE invoices
     SET subtotal = v_subtotal,
         cgst_amount = v_cgst,
         sgst_amount = v_sgst,
         igst_amount = v_igst,
         total_tax = v_tax,
         total_amount = v_total,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = NEW.invoice_id;
END //

-- Validate stock on item quantity/product update
CREATE TRIGGER trg_invoice_items_before_update
BEFORE UPDATE ON invoice_items
FOR EACH ROW
BEGIN
  DECLARE v_stock INT DEFAULT 0;
  DECLARE v_delta INT DEFAULT 0;
  DECLARE v_supply_type ENUM('INTRA_STATE', 'INTER_STATE');

  IF NEW.quantity <= 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Quantity must be greater than zero';
  END IF;

  SELECT stock_qty
    INTO v_stock
    FROM products
   WHERE id = NEW.product_id
   FOR UPDATE;

  IF NEW.product_id = OLD.product_id THEN
    SET v_delta = NEW.quantity - OLD.quantity;
    IF v_delta > 0 AND v_stock < v_delta THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Insufficient stock';
    END IF;
  ELSE
    IF v_stock < NEW.quantity THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Insufficient stock';
    END IF;
  END IF;

  -- Recompute GST/line totals if pricing/qty fields changed without manual override
  IF NEW.quantity <> OLD.quantity
     OR NEW.unit_price <> OLD.unit_price
     OR NEW.discount_amount <> OLD.discount_amount
     OR NEW.gst_rate <> OLD.gst_rate THEN
    IF NEW.taxable_amount = OLD.taxable_amount THEN
      SET NEW.taxable_amount = ROUND((NEW.quantity * NEW.unit_price) - NEW.discount_amount, 2);
    END IF;

    IF NEW.cgst_amount = OLD.cgst_amount AND NEW.sgst_amount = OLD.sgst_amount AND NEW.igst_amount = OLD.igst_amount THEN
      SELECT supply_type INTO v_supply_type FROM invoices WHERE id = NEW.invoice_id;
      IF v_supply_type = 'INTRA_STATE' THEN
        SET NEW.cgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
        SET NEW.sgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
        SET NEW.igst_amount = 0.00;
      ELSE
        SET NEW.cgst_amount = 0.00;
        SET NEW.sgst_amount = 0.00;
        SET NEW.igst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 100.00), 2);
      END IF;
    END IF;

    IF NEW.line_total = OLD.line_total THEN
      SET NEW.line_total = ROUND(NEW.taxable_amount + NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount, 2);
    END IF;
  END IF;
END //

-- Adjust product stock & resync invoice totals after item update
CREATE TRIGGER trg_invoice_items_after_update
AFTER UPDATE ON invoice_items
FOR EACH ROW
BEGIN
  DECLARE v_subtotal DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_tax DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  IF NEW.product_id = OLD.product_id THEN
    IF NEW.quantity <> OLD.quantity THEN
      UPDATE products
         SET stock_qty = stock_qty + (OLD.quantity - NEW.quantity)
       WHERE id = NEW.product_id;

      INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
      VALUES (NEW.product_id, (OLD.quantity - NEW.quantity), 'ADJUSTMENT', 'INVOICE', NEW.invoice_id, CONCAT('Updated invoice item #', NEW.id));
    END IF;
  ELSE
    UPDATE products SET stock_qty = stock_qty + OLD.quantity WHERE id = OLD.product_id;
    UPDATE products SET stock_qty = stock_qty - NEW.quantity WHERE id = NEW.product_id;

    INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
    VALUES (OLD.product_id, OLD.quantity, 'RETURN', 'INVOICE', OLD.invoice_id, CONCAT('Replaced product in item #', OLD.id));

    INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
    VALUES (NEW.product_id, -NEW.quantity, 'SALE', 'INVOICE', NEW.invoice_id, CONCAT('Swapped product into item #', NEW.id));
  END IF;

  SELECT COALESCE(SUM(taxable_amount), 0.00),
         COALESCE(SUM(cgst_amount), 0.00),
         COALESCE(SUM(sgst_amount), 0.00),
         COALESCE(SUM(igst_amount), 0.00)
    INTO v_subtotal, v_cgst, v_sgst, v_igst
    FROM invoice_items
   WHERE invoice_id = NEW.invoice_id;

  SELECT paid_amount
    INTO v_paid
    FROM invoices
   WHERE id = NEW.invoice_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = ROUND(v_subtotal + v_tax, 2);

  UPDATE invoices
     SET subtotal = v_subtotal,
         cgst_amount = v_cgst,
         sgst_amount = v_sgst,
         igst_amount = v_igst,
         total_tax = v_tax,
         total_amount = v_total,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = NEW.invoice_id;
END //

-- Restore product stock & resync invoice totals after item deletion
CREATE TRIGGER trg_invoice_items_after_delete
AFTER DELETE ON invoice_items
FOR EACH ROW
BEGIN
  DECLARE v_subtotal DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_tax DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_inv_status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');

  SELECT paid_amount, status
    INTO v_paid, v_inv_status
    FROM invoices
   WHERE id = OLD.invoice_id;

  IF v_inv_status <> 'CANCELLED' THEN
    UPDATE products
       SET stock_qty = stock_qty + OLD.quantity
     WHERE id = OLD.product_id;

    INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
    VALUES (OLD.product_id, OLD.quantity, 'RETURN', 'INVOICE', OLD.invoice_id, CONCAT('Removed invoice item #', OLD.id));
  END IF;

  SELECT COALESCE(SUM(taxable_amount), 0.00),
         COALESCE(SUM(cgst_amount), 0.00),
         COALESCE(SUM(sgst_amount), 0.00),
         COALESCE(SUM(igst_amount), 0.00)
    INTO v_subtotal, v_cgst, v_sgst, v_igst
    FROM invoice_items
   WHERE invoice_id = OLD.invoice_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = ROUND(v_subtotal + v_tax, 2);

  UPDATE invoices
     SET subtotal = v_subtotal,
         cgst_amount = v_cgst,
         sgst_amount = v_sgst,
         igst_amount = v_igst,
         total_tax = v_tax,
         total_amount = v_total,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = OLD.invoice_id;
END //

-- Restore stock when an invoice is marked CANCELLED and audit status/total changes
CREATE TRIGGER trg_invoices_after_update
AFTER UPDATE ON invoices
FOR EACH ROW
BEGIN
  IF OLD.status <> 'CANCELLED' AND NEW.status = 'CANCELLED' THEN
    UPDATE products p
    INNER JOIN invoice_items ii ON ii.product_id = p.id
       SET p.stock_qty = p.stock_qty + ii.quantity
     WHERE ii.invoice_id = NEW.id;

    INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
    SELECT ii.product_id, ii.quantity, 'RETURN', 'INVOICE', NEW.id, CONCAT('Invoice cancelled: ', NEW.invoice_number)
      FROM invoice_items ii
     WHERE ii.invoice_id = NEW.id;
  END IF;

  IF OLD.status <> NEW.status
     OR OLD.subtotal <> NEW.subtotal
     OR OLD.discount_amount <> NEW.discount_amount
     OR OLD.total_tax <> NEW.total_tax
     OR OLD.total_amount <> NEW.total_amount
     OR OLD.paid_amount <> NEW.paid_amount THEN
    INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
    VALUES (
      'invoices',
      NEW.id,
      'UPDATE',
      JSON_OBJECT(
        'id', OLD.id,
        'invoice_number', OLD.invoice_number,
        'customer_id', OLD.customer_id,
        'invoice_date', OLD.invoice_date,
        'supply_type', OLD.supply_type,
        'subtotal', OLD.subtotal,
        'discount_amount', OLD.discount_amount,
        'total_tax', OLD.total_tax,
        'total_amount', OLD.total_amount,
        'paid_amount', OLD.paid_amount,
        'status', OLD.status
      ),
      JSON_OBJECT(
        'id', NEW.id,
        'invoice_number', NEW.invoice_number,
        'customer_id', NEW.customer_id,
        'invoice_date', NEW.invoice_date,
        'supply_type', NEW.supply_type,
        'subtotal', NEW.subtotal,
        'discount_amount', NEW.discount_amount,
        'total_tax', NEW.total_tax,
        'total_amount', NEW.total_amount,
        'paid_amount', NEW.paid_amount,
        'status', NEW.status
      ),
      @app_user_id
    );
  END IF;
END //

-- Validate payment amount against remaining invoice balance (after credit notes) before insert
CREATE TRIGGER trg_payments_before_insert
BEFORE INSERT ON payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cn_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');

  IF NEW.amount <= 0.00 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Payment amount must be greater than zero';
  END IF;

  SELECT total_amount, paid_amount, status
    INTO v_total, v_paid, v_status
    FROM invoices
   WHERE id = NEW.invoice_id
   FOR UPDATE;

  IF v_status = 'CANCELLED' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Cannot record payment for a cancelled invoice';
  END IF;

  SELECT COALESCE(SUM(total_amount), 0.00)
    INTO v_cn_total
    FROM credit_notes
   WHERE invoice_id = NEW.invoice_id;

  IF (v_paid + NEW.amount) > GREATEST(0.00, v_total - v_cn_total) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Payment amount exceeds remaining invoice balance';
  END IF;
END //

-- Update invoice paid_amount and status after payment insert
CREATE TRIGGER trg_payments_after_insert
AFTER INSERT ON payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cn_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_net_due_base DECIMAL(12,2) DEFAULT 0.00;

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM payments
   WHERE invoice_id = NEW.invoice_id;

  SELECT total_amount
    INTO v_total
    FROM invoices
   WHERE id = NEW.invoice_id;

  SELECT COALESCE(SUM(total_amount), 0.00)
    INTO v_cn_total
    FROM credit_notes
   WHERE invoice_id = NEW.invoice_id;

  SET v_net_due_base = GREATEST(0.00, v_total - v_cn_total);

  UPDATE invoices
     SET paid_amount = v_paid,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_net_due_base AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = NEW.invoice_id;
END //

-- Recalculate invoice paid_amount and status after payment deletion
CREATE TRIGGER trg_payments_after_delete
AFTER DELETE ON payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cn_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_net_due_base DECIMAL(12,2) DEFAULT 0.00;

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM payments
   WHERE invoice_id = OLD.invoice_id;

  SELECT total_amount
    INTO v_total
    FROM invoices
   WHERE id = OLD.invoice_id;

  SELECT COALESCE(SUM(total_amount), 0.00)
    INTO v_cn_total
    FROM credit_notes
   WHERE invoice_id = OLD.invoice_id;

  SET v_net_due_base = GREATEST(0.00, v_total - v_cn_total);

  UPDATE invoices
     SET paid_amount = v_paid,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_net_due_base AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = OLD.invoice_id;
END //

-- Validate returned quantity & compute credit note line taxes before insert
CREATE TRIGGER trg_credit_note_items_before_insert
BEFORE INSERT ON credit_note_items
FOR EACH ROW
BEGIN
  DECLARE v_cn_invoice_id INT UNSIGNED DEFAULT 0;
  DECLARE v_inv_status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');
  DECLARE v_item_invoice_id INT UNSIGNED DEFAULT 0;
  DECLARE v_item_product_id INT UNSIGNED DEFAULT 0;
  DECLARE v_orig_qty INT DEFAULT 0;
  DECLARE v_orig_taxable DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_orig_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_orig_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_orig_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_already_returned INT DEFAULT 0;

  IF NEW.quantity <= 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Credit note quantity must be greater than zero';
  END IF;

  SELECT cn.invoice_id, i.status
    INTO v_cn_invoice_id, v_inv_status
    FROM credit_notes cn
    INNER JOIN invoices i ON i.id = cn.invoice_id
   WHERE cn.id = NEW.credit_note_id;

  IF v_inv_status = 'CANCELLED' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Cannot issue credit note for a cancelled invoice';
  END IF;

  SELECT invoice_id, product_id, quantity, taxable_amount, cgst_amount, sgst_amount, igst_amount
    INTO v_item_invoice_id, v_item_product_id, v_orig_qty, v_orig_taxable, v_orig_cgst, v_orig_sgst, v_orig_igst
    FROM invoice_items
   WHERE id = NEW.invoice_item_id
   FOR UPDATE;

  IF v_item_invoice_id <> v_cn_invoice_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Invoice item does not belong to the credit note invoice';
  END IF;

  SET NEW.product_id = v_item_product_id;

  SELECT COALESCE(SUM(quantity), 0)
    INTO v_already_returned
    FROM credit_note_items
   WHERE invoice_item_id = NEW.invoice_item_id;

  IF NEW.quantity > (v_orig_qty - v_already_returned) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Credit note quantity exceeds remaining returnable quantity';
  END IF;

  IF NEW.taxable_amount = 0.00 THEN
    SET NEW.taxable_amount = ROUND(v_orig_taxable * (NEW.quantity / v_orig_qty), 2);
  END IF;

  IF NEW.cgst_amount = 0.00 AND NEW.sgst_amount = 0.00 AND NEW.igst_amount = 0.00 THEN
    SET NEW.cgst_amount = ROUND(v_orig_cgst * (NEW.quantity / v_orig_qty), 2);
    SET NEW.sgst_amount = ROUND(v_orig_sgst * (NEW.quantity / v_orig_qty), 2);
    SET NEW.igst_amount = ROUND(v_orig_igst * (NEW.quantity / v_orig_qty), 2);
  END IF;

  IF NEW.line_total = 0.00 THEN
    SET NEW.line_total = ROUND(NEW.taxable_amount + NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount, 2);
  END IF;
END //

-- Restore stock, log movement & recompute credit note totals after item insert
CREATE TRIGGER trg_credit_note_items_after_insert
AFTER INSERT ON credit_note_items
FOR EACH ROW
BEGIN
  DECLARE v_subtotal DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_tax DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_invoice_id INT UNSIGNED DEFAULT 0;
  DECLARE v_inv_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_inv_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_inv_cn_total DECIMAL(12,2) DEFAULT 0.00;

  UPDATE products
     SET stock_qty = stock_qty + NEW.quantity
   WHERE id = NEW.product_id;

  INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
  VALUES (NEW.product_id, NEW.quantity, 'RETURN', 'CREDIT_NOTE', NEW.credit_note_id, CONCAT('Returned via credit note #', NEW.credit_note_id));

  SELECT COALESCE(SUM(taxable_amount), 0.00),
         COALESCE(SUM(cgst_amount), 0.00),
         COALESCE(SUM(sgst_amount), 0.00),
         COALESCE(SUM(igst_amount), 0.00)
    INTO v_subtotal, v_cgst, v_sgst, v_igst
    FROM credit_note_items
   WHERE credit_note_id = NEW.credit_note_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = ROUND(v_subtotal + v_tax, 2);

  UPDATE credit_notes
     SET subtotal = v_subtotal,
         cgst_amount = v_cgst,
         sgst_amount = v_sgst,
         igst_amount = v_igst,
         total_tax = v_tax,
         total_amount = v_total
   WHERE id = NEW.credit_note_id;

  SELECT invoice_id
    INTO v_invoice_id
    FROM credit_notes
   WHERE id = NEW.credit_note_id;

  SELECT total_amount, paid_amount
    INTO v_inv_total, v_inv_paid
    FROM invoices
   WHERE id = v_invoice_id;

  SELECT COALESCE(SUM(total_amount), 0.00)
    INTO v_inv_cn_total
    FROM credit_notes
   WHERE invoice_id = v_invoice_id;

  IF v_inv_paid > 0.00 AND v_inv_paid >= GREATEST(0.00, v_inv_total - v_inv_cn_total) THEN
    UPDATE invoices
       SET status = 'PAID'
     WHERE id = v_invoice_id
       AND status <> 'CANCELLED';
  END IF;
END //

-- ============================================================================
-- AUDIT LOG TRIGGERS (Reads @app_user_id set by backend db.withUser())
-- ============================================================================

-- Products audit triggers
CREATE TRIGGER trg_audit_products_insert
AFTER INSERT ON products
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'products',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'category_id', NEW.category_id, 'sku', NEW.sku, 'name', NEW.name,
      'hsn_code', NEW.hsn_code, 'unit', NEW.unit, 'purchase_price', NEW.purchase_price,
      'selling_price', NEW.selling_price, 'gst_rate', NEW.gst_rate,
      'stock_qty', NEW.stock_qty, 'reorder_level', NEW.reorder_level, 'is_active', NEW.is_active
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_products_update
AFTER UPDATE ON products
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'products',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'category_id', OLD.category_id, 'sku', OLD.sku, 'name', OLD.name,
      'hsn_code', OLD.hsn_code, 'unit', OLD.unit, 'purchase_price', OLD.purchase_price,
      'selling_price', OLD.selling_price, 'gst_rate', OLD.gst_rate,
      'stock_qty', OLD.stock_qty, 'reorder_level', OLD.reorder_level, 'is_active', OLD.is_active
    ),
    JSON_OBJECT(
      'id', NEW.id, 'category_id', NEW.category_id, 'sku', NEW.sku, 'name', NEW.name,
      'hsn_code', NEW.hsn_code, 'unit', NEW.unit, 'purchase_price', NEW.purchase_price,
      'selling_price', NEW.selling_price, 'gst_rate', NEW.gst_rate,
      'stock_qty', NEW.stock_qty, 'reorder_level', NEW.reorder_level, 'is_active', NEW.is_active
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_products_delete
AFTER DELETE ON products
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'products',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'category_id', OLD.category_id, 'sku', OLD.sku, 'name', OLD.name,
      'hsn_code', OLD.hsn_code, 'unit', OLD.unit, 'purchase_price', OLD.purchase_price,
      'selling_price', OLD.selling_price, 'gst_rate', OLD.gst_rate,
      'stock_qty', OLD.stock_qty, 'reorder_level', OLD.reorder_level, 'is_active', OLD.is_active
    ),
    NULL,
    @app_user_id
  );
END //

-- Customers audit triggers
CREATE TRIGGER trg_audit_customers_insert
AFTER INSERT ON customers
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'customers',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'name', NEW.name, 'company_name', NEW.company_name, 'gstin', NEW.gstin,
      'email', NEW.email, 'phone', NEW.phone, 'city', NEW.city,
      'state', NEW.state, 'state_code', NEW.state_code, 'pincode', NEW.pincode
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_customers_update
AFTER UPDATE ON customers
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'customers',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'name', OLD.name, 'company_name', OLD.company_name, 'gstin', OLD.gstin,
      'email', OLD.email, 'phone', OLD.phone, 'city', OLD.city,
      'state', OLD.state, 'state_code', OLD.state_code, 'pincode', OLD.pincode
    ),
    JSON_OBJECT(
      'id', NEW.id, 'name', NEW.name, 'company_name', NEW.company_name, 'gstin', NEW.gstin,
      'email', NEW.email, 'phone', NEW.phone, 'city', NEW.city,
      'state', NEW.state, 'state_code', NEW.state_code, 'pincode', NEW.pincode
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_customers_delete
AFTER DELETE ON customers
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'customers',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'name', OLD.name, 'company_name', OLD.company_name, 'gstin', OLD.gstin,
      'email', OLD.email, 'phone', OLD.phone, 'city', OLD.city,
      'state', OLD.state, 'state_code', OLD.state_code, 'pincode', OLD.pincode
    ),
    NULL,
    @app_user_id
  );
END //

-- Invoices audit triggers (UPDATE handled in trg_invoices_after_update)
CREATE TRIGGER trg_audit_invoices_insert
AFTER INSERT ON invoices
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'invoices',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'invoice_number', NEW.invoice_number, 'customer_id', NEW.customer_id,
      'invoice_date', NEW.invoice_date, 'supply_type', NEW.supply_type,
      'subtotal', NEW.subtotal, 'discount_amount', NEW.discount_amount,
      'total_tax', NEW.total_tax, 'total_amount', NEW.total_amount,
      'paid_amount', NEW.paid_amount, 'status', NEW.status
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_invoices_delete
AFTER DELETE ON invoices
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'invoices',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'invoice_number', OLD.invoice_number, 'customer_id', OLD.customer_id,
      'invoice_date', OLD.invoice_date, 'supply_type', OLD.supply_type,
      'subtotal', OLD.subtotal, 'discount_amount', OLD.discount_amount,
      'total_tax', OLD.total_tax, 'total_amount', OLD.total_amount,
      'paid_amount', OLD.paid_amount, 'status', OLD.status
    ),
    NULL,
    @app_user_id
  );
END //

-- Payments audit triggers
CREATE TRIGGER trg_audit_payments_insert
AFTER INSERT ON payments
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'payments',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'invoice_id', NEW.invoice_id, 'payment_date', NEW.payment_date,
      'amount', NEW.amount, 'payment_method', NEW.payment_method,
      'reference_number', NEW.reference_number, 'recorded_by', NEW.recorded_by
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_payments_update
AFTER UPDATE ON payments
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'payments',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'invoice_id', OLD.invoice_id, 'payment_date', OLD.payment_date,
      'amount', OLD.amount, 'payment_method', OLD.payment_method,
      'reference_number', OLD.reference_number, 'recorded_by', OLD.recorded_by
    ),
    JSON_OBJECT(
      'id', NEW.id, 'invoice_id', NEW.invoice_id, 'payment_date', NEW.payment_date,
      'amount', NEW.amount, 'payment_method', NEW.payment_method,
      'reference_number', NEW.reference_number, 'recorded_by', NEW.recorded_by
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_payments_delete
AFTER DELETE ON payments
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'payments',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'invoice_id', OLD.invoice_id, 'payment_date', OLD.payment_date,
      'amount', OLD.amount, 'payment_method', OLD.payment_method,
      'reference_number', OLD.reference_number, 'recorded_by', OLD.recorded_by
    ),
    NULL,
    @app_user_id
  );
END //

-- Users audit triggers (strictly exclude password_hash)
CREATE TRIGGER trg_audit_users_insert
AFTER INSERT ON users
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'users',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'username', NEW.username, 'full_name', NEW.full_name,
      'email', NEW.email, 'phone', NEW.phone, 'role', NEW.role,
      'is_active', NEW.is_active, 'created_by', NEW.created_by
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_users_update
AFTER UPDATE ON users
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'users',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'username', OLD.username, 'full_name', OLD.full_name,
      'email', OLD.email, 'phone', OLD.phone, 'role', OLD.role,
      'is_active', OLD.is_active, 'created_by', OLD.created_by
    ),
    JSON_OBJECT(
      'id', NEW.id, 'username', NEW.username, 'full_name', NEW.full_name,
      'email', NEW.email, 'phone', NEW.phone, 'role', NEW.role,
      'is_active', NEW.is_active, 'created_by', NEW.created_by
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_users_delete
AFTER DELETE ON users
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'users',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'username', OLD.username, 'full_name', OLD.full_name,
      'email', OLD.email, 'phone', OLD.phone, 'role', OLD.role,
      'is_active', OLD.is_active, 'created_by', OLD.created_by
    ),
    NULL,
    @app_user_id
  );
END //

-- Business settings audit triggers
CREATE TRIGGER trg_audit_business_settings_insert
AFTER INSERT ON business_settings
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'business_settings',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'business_name', NEW.business_name, 'gstin', NEW.gstin,
      'state', NEW.state, 'state_code', NEW.state_code, 'invoice_prefix', NEW.invoice_prefix,
      'upi_id', NEW.upi_id, 'bank_details', NEW.bank_details,
      'phone', NEW.phone, 'email', NEW.email
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_business_settings_update
AFTER UPDATE ON business_settings
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'business_settings',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'business_name', OLD.business_name, 'gstin', OLD.gstin,
      'state', OLD.state, 'state_code', OLD.state_code, 'invoice_prefix', OLD.invoice_prefix,
      'upi_id', OLD.upi_id, 'bank_details', OLD.bank_details,
      'phone', OLD.phone, 'email', OLD.email
    ),
    JSON_OBJECT(
      'id', NEW.id, 'business_name', NEW.business_name, 'gstin', NEW.gstin,
      'state', NEW.state, 'state_code', NEW.state_code, 'invoice_prefix', NEW.invoice_prefix,
      'upi_id', NEW.upi_id, 'bank_details', NEW.bank_details,
      'phone', NEW.phone, 'email', NEW.email
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_business_settings_delete
AFTER DELETE ON business_settings
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'business_settings',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'business_name', OLD.business_name, 'gstin', OLD.gstin,
      'state', OLD.state, 'state_code', OLD.state_code, 'invoice_prefix', OLD.invoice_prefix,
      'phone', OLD.phone, 'email', OLD.email
    ),
    NULL,
    @app_user_id
  );
END //

-- Credit notes audit triggers
CREATE TRIGGER trg_audit_credit_notes_insert
AFTER INSERT ON credit_notes
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'credit_notes',
    NEW.id,
    'INSERT',
    NULL,
    JSON_OBJECT(
      'id', NEW.id, 'credit_note_number', NEW.credit_note_number, 'invoice_id', NEW.invoice_id,
      'customer_id', NEW.customer_id, 'note_date', NEW.note_date, 'reason', NEW.reason,
      'subtotal', NEW.subtotal, 'total_tax', NEW.total_tax, 'total_amount', NEW.total_amount
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_credit_notes_update
AFTER UPDATE ON credit_notes
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'credit_notes',
    NEW.id,
    'UPDATE',
    JSON_OBJECT(
      'id', OLD.id, 'credit_note_number', OLD.credit_note_number, 'invoice_id', OLD.invoice_id,
      'customer_id', OLD.customer_id, 'note_date', OLD.note_date, 'reason', OLD.reason,
      'subtotal', OLD.subtotal, 'total_tax', OLD.total_tax, 'total_amount', OLD.total_amount
    ),
    JSON_OBJECT(
      'id', NEW.id, 'credit_note_number', NEW.credit_note_number, 'invoice_id', NEW.invoice_id,
      'customer_id', NEW.customer_id, 'note_date', NEW.note_date, 'reason', NEW.reason,
      'subtotal', NEW.subtotal, 'total_tax', NEW.total_tax, 'total_amount', NEW.total_amount
    ),
    @app_user_id
  );
END //

CREATE TRIGGER trg_audit_credit_notes_delete
AFTER DELETE ON credit_notes
FOR EACH ROW
BEGIN
  INSERT INTO audit_logs (table_name, record_id, action, old_values, new_values, changed_by)
  VALUES (
    'credit_notes',
    OLD.id,
    'DELETE',
    JSON_OBJECT(
      'id', OLD.id, 'credit_note_number', OLD.credit_note_number, 'invoice_id', OLD.invoice_id,
      'customer_id', OLD.customer_id, 'note_date', OLD.note_date, 'reason', OLD.reason,
      'subtotal', OLD.subtotal, 'total_tax', OLD.total_tax, 'total_amount', OLD.total_amount
    ),
    NULL,
    @app_user_id
  );
END //

-- ============================================================================
-- PURCHASE & SUPPLIER PAYMENT TRIGGERS
-- ============================================================================

-- Validate quantity & compute purchase item GST totals before insert
CREATE TRIGGER trg_purchase_items_before_insert
BEFORE INSERT ON purchase_items
FOR EACH ROW
BEGIN
  DECLARE v_supply_type ENUM('INTRA_STATE', 'INTER_STATE');

  IF NEW.quantity <= 0 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Purchase quantity must be greater than zero';
  END IF;

  SELECT supply_type
    INTO v_supply_type
    FROM purchases
   WHERE id = NEW.purchase_id;

  IF NEW.taxable_amount = 0.00 THEN
    SET NEW.taxable_amount = ROUND(NEW.quantity * NEW.unit_cost, 2);
  END IF;

  IF NEW.cgst_amount = 0.00 AND NEW.sgst_amount = 0.00 AND NEW.igst_amount = 0.00 AND NEW.gst_rate > 0.00 THEN
    IF v_supply_type = 'INTRA_STATE' THEN
      SET NEW.cgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
      SET NEW.sgst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 200.00), 2);
      SET NEW.igst_amount = 0.00;
    ELSE
      SET NEW.cgst_amount = 0.00;
      SET NEW.sgst_amount = 0.00;
      SET NEW.igst_amount = ROUND(NEW.taxable_amount * (NEW.gst_rate / 100.00), 2);
    END IF;
  END IF;

  IF NEW.line_total = 0.00 THEN
    SET NEW.line_total = ROUND(NEW.taxable_amount + NEW.cgst_amount + NEW.sgst_amount + NEW.igst_amount, 2);
  END IF;
END //

-- Increase product stock, update latest purchase_price, log stock movement & sync purchase totals
CREATE TRIGGER trg_purchase_items_after_insert
AFTER INSERT ON purchase_items
FOR EACH ROW
BEGIN
  DECLARE v_subtotal DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_cgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_sgst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_igst DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_tax DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  UPDATE products
     SET stock_qty = stock_qty + NEW.quantity,
         purchase_price = NEW.unit_cost
   WHERE id = NEW.product_id;

  INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
  VALUES (NEW.product_id, NEW.quantity, 'PURCHASE', 'PURCHASE', NEW.purchase_id, CONCAT('Purchased via purchase #', NEW.purchase_id));

  SELECT COALESCE(SUM(taxable_amount), 0.00),
         COALESCE(SUM(cgst_amount), 0.00),
         COALESCE(SUM(sgst_amount), 0.00),
         COALESCE(SUM(igst_amount), 0.00)
    INTO v_subtotal, v_cgst, v_sgst, v_igst
    FROM purchase_items
   WHERE purchase_id = NEW.purchase_id;

  SELECT paid_amount
    INTO v_paid
    FROM purchases
   WHERE id = NEW.purchase_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = ROUND(v_subtotal + v_tax, 2);

  UPDATE purchases
     SET subtotal = v_subtotal,
         cgst_amount = v_cgst,
         sgst_amount = v_sgst,
         igst_amount = v_igst,
         total_tax = v_tax,
         total_amount = v_total,
         status = CASE
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = NEW.purchase_id;
END //

-- Validate supplier payment amount against remaining purchase balance before insert
CREATE TRIGGER trg_supplier_payments_before_insert
BEFORE INSERT ON supplier_payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  IF NEW.amount <= 0.00 THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Payment amount must be greater than zero';
  END IF;

  SELECT total_amount, paid_amount
    INTO v_total, v_paid
    FROM purchases
   WHERE id = NEW.purchase_id
   FOR UPDATE;

  IF (v_paid + NEW.amount) > v_total THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Payment amount exceeds remaining purchase balance';
  END IF;
END //

-- Sync purchase paid_amount and status after supplier payment insert
CREATE TRIGGER trg_supplier_payments_after_insert
AFTER INSERT ON supplier_payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM supplier_payments
   WHERE purchase_id = NEW.purchase_id;

  SELECT total_amount
    INTO v_total
    FROM purchases
   WHERE id = NEW.purchase_id;

  UPDATE purchases
     SET paid_amount = v_paid,
         status = CASE
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = NEW.purchase_id;
END //

-- Sync purchase paid_amount and status after supplier payment deletion
CREATE TRIGGER trg_supplier_payments_after_delete
AFTER DELETE ON supplier_payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM supplier_payments
   WHERE purchase_id = OLD.purchase_id;

  SELECT total_amount
    INTO v_total
    FROM purchases
   WHERE id = OLD.purchase_id;

  UPDATE purchases
     SET paid_amount = v_paid,
         status = CASE
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = OLD.purchase_id;
END //

DELIMITER ;

-- ============================================================================
-- VIEWS (Reporting, Dashboard & Staff Management Views)
-- ============================================================================

-- View 1: Comprehensive invoice summary with customer info, credit notes & balance due
CREATE VIEW v_invoice_summary AS
SELECT
  i.id AS invoice_id,
  i.invoice_number,
  i.invoice_date,
  i.due_date,
  i.customer_id,
  c.name AS customer_name,
  c.company_name AS customer_company,
  c.gstin AS customer_gstin,
  c.state AS customer_state,
  i.supply_type,
  i.subtotal,
  i.discount_amount,
  i.cgst_amount,
  i.sgst_amount,
  i.igst_amount,
  i.total_tax,
  i.total_amount,
  i.paid_amount,
  COALESCE(cn.credit_notes_total, 0.00) AS credit_notes_total,
  GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE(cn.credit_notes_total, 0.00), 2)) AS balance_due,
  i.status,
  u.full_name AS created_by_name,
  (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
FROM invoices i
INNER JOIN customers c ON c.id = i.customer_id
INNER JOIN users u ON u.id = i.created_by
LEFT JOIN (
  SELECT invoice_id, ROUND(SUM(total_amount), 2) AS credit_notes_total
    FROM credit_notes
   GROUP BY invoice_id
) cn ON cn.invoice_id = i.id;

-- View 2: Monthly GST tax liability & revenue summary (excludes CANCELLED, subtracts credit notes in issue month)
CREATE VIEW v_gst_monthly_summary AS
SELECT
  t.billing_month,
  t.supply_type,
  SUM(t.inv_cnt) AS invoice_count,
  ROUND(SUM(t.taxable_value), 2) AS total_taxable_value,
  ROUND(SUM(t.cgst), 2) AS total_cgst,
  ROUND(SUM(t.sgst), 2) AS total_sgst,
  ROUND(SUM(t.igst), 2) AS total_igst,
  ROUND(SUM(t.total_tax), 2) AS total_gst_collected,
  ROUND(SUM(t.gross_revenue), 2) AS gross_revenue,
  ROUND(SUM(t.collected), 2) AS total_collected,
  ROUND(SUM(t.outstanding), 2) AS total_outstanding
FROM (
  SELECT
    DATE_FORMAT(i.invoice_date, '%Y-%m') AS billing_month,
    i.supply_type,
    1 AS inv_cnt,
    i.subtotal AS taxable_value,
    i.cgst_amount AS cgst,
    i.sgst_amount AS sgst,
    i.igst_amount AS igst,
    i.total_tax AS total_tax,
    i.total_amount AS gross_revenue,
    i.paid_amount AS collected,
    (i.total_amount - i.paid_amount) AS outstanding
  FROM invoices i
  WHERE i.status <> 'CANCELLED'
  UNION ALL
  SELECT
    DATE_FORMAT(cn.note_date, '%Y-%m') AS billing_month,
    inv.supply_type,
    0 AS inv_cnt,
    -cn.subtotal AS taxable_value,
    -cn.cgst_amount AS cgst,
    -cn.sgst_amount AS sgst,
    -cn.igst_amount AS igst,
    -cn.total_tax AS total_tax,
    -cn.total_amount AS gross_revenue,
    0.00 AS collected,
    -cn.total_amount AS outstanding
  FROM credit_notes cn
  INNER JOIN invoices inv ON inv.id = cn.invoice_id
  WHERE inv.status <> 'CANCELLED'
) AS t
GROUP BY t.billing_month, t.supply_type;

-- View 3: Low-stock & out-of-stock active products for reorder alerts
CREATE VIEW v_low_stock_products AS
SELECT
  p.id AS product_id,
  p.sku,
  p.name AS product_name,
  c.name AS category_name,
  p.hsn_code,
  p.unit,
  p.stock_qty,
  p.reorder_level,
  GREATEST(0, p.reorder_level - p.stock_qty) AS shortage_qty,
  p.purchase_price,
  p.selling_price,
  CASE
    WHEN p.stock_qty = 0 THEN 'OUT_OF_STOCK'
    ELSE 'LOW_STOCK'
  END AS stock_status
FROM products p
INNER JOIN categories c ON c.id = p.category_id
WHERE p.is_active = 1
  AND p.stock_qty <= p.reorder_level;

-- Alias view for low-stock products
CREATE VIEW v_low_stock AS
SELECT * FROM v_low_stock_products;

-- View 4: Outstanding invoices with unpaid/partial balance due after credit notes
CREATE VIEW v_outstanding AS
SELECT
  i.id AS invoice_id,
  i.invoice_number,
  i.invoice_date,
  i.due_date,
  i.customer_id,
  c.name AS customer_name,
  c.company_name AS customer_company,
  c.phone AS customer_phone,
  i.total_amount,
  i.paid_amount,
  COALESCE(cn.credit_notes_total, 0.00) AS credit_notes_total,
  GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE(cn.credit_notes_total, 0.00), 2)) AS balance_due,
  i.status
FROM invoices i
INNER JOIN customers c ON c.id = i.customer_id
LEFT JOIN (
  SELECT invoice_id, ROUND(SUM(total_amount), 2) AS credit_notes_total
    FROM credit_notes
   GROUP BY invoice_id
) cn ON cn.invoice_id = i.id
WHERE i.status IN ('UNPAID', 'PARTIAL')
  AND GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE(cn.credit_notes_total, 0.00), 2)) > 0.00;

-- View 5: Monthly GST summary aggregated per billing month (excludes CANCELLED, net of credit notes)
CREATE VIEW v_monthly_gst AS
SELECT
  billing_month,
  SUM(invoice_count) AS invoice_count,
  ROUND(SUM(total_taxable_value), 2) AS total_taxable_value,
  ROUND(SUM(total_cgst), 2) AS total_cgst,
  ROUND(SUM(total_sgst), 2) AS total_sgst,
  ROUND(SUM(total_igst), 2) AS total_igst,
  ROUND(SUM(total_gst_collected), 2) AS total_gst_collected,
  ROUND(SUM(gross_revenue), 2) AS gross_revenue,
  ROUND(SUM(total_collected), 2) AS total_collected,
  ROUND(SUM(total_outstanding), 2) AS total_outstanding
FROM v_gst_monthly_summary
GROUP BY billing_month;

-- View 6: Staff summary (one row per cashier user, including zero-sales staff)
CREATE VIEW v_staff_summary AS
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

-- View 7: Staff sales log (one row per invoice item, including cancelled invoices)
CREATE VIEW v_staff_sales_log AS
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

-- View 8: Monthly Input Tax Credit (ITC) summary from purchases
CREATE VIEW v_input_tax_credit AS
SELECT
  DATE_FORMAT(p.purchase_date, '%Y-%m') AS billing_month,
  COUNT(p.id) AS purchase_count,
  ROUND(SUM(p.subtotal), 2) AS total_taxable_value,
  ROUND(SUM(p.cgst_amount), 2) AS total_itc_cgst,
  ROUND(SUM(p.sgst_amount), 2) AS total_itc_sgst,
  ROUND(SUM(p.igst_amount), 2) AS total_itc_igst,
  ROUND(SUM(p.total_tax), 2) AS total_itc,
  ROUND(SUM(p.total_amount), 2) AS total_purchase_value,
  ROUND(SUM(p.paid_amount), 2) AS total_paid
FROM purchases p
GROUP BY DATE_FORMAT(p.purchase_date, '%Y-%m');

-- ============================================================================
-- SEED DATA (Realistic Indian GST Billing Sample Data)
-- ============================================================================

-- Users (Placeholder admin seed user replaced/managed via backend/src/scripts/createAdmin.js)
INSERT INTO users (id, username, full_name, email, phone, password_hash, role, is_active, created_by) VALUES
  (1, 'admin', 'Aarav Sharma', 'admin@gstbilling.in', '9820011223', '$2b$10$PLACEHOLDERSEEDHASHREPLACEBYCREATEADMINSCRIPT0000000000', 'admin', 1, NULL),
  (2, 'priya', 'Priya Nair', 'priya@gstbilling.in', '9820044556', '$2b$10$MP.JA28avj4N8giZlToWoeA09nMs/t9UGwl5tBab0Yw9Hdrvpn406', 'cashier', 1, 1);

-- Business Settings (Seller registered in Maharashtra - State Code 27)
INSERT INTO business_settings (id, business_name, gstin, address, city, state, state_code, pincode, phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions) VALUES
  (1, 'Apex Tech & Office Solutions Pvt. Ltd.', '27AABCA1234F1Z9', '402, Trade Center, Bandra Kurla Complex', 'Mumbai', 'Maharashtra', '27', '400051', '+91-22-40012345', 'billing@apextech.in', 'INV', 'apextech@hdfcbank', NULL, 'HDFC Bank, BKC Branch | A/c No: 50200012345678 | IFSC: HDFC0000060', '1. Goods once sold will not be returned without a valid GST Credit Note.\n2. All disputes subject to Mumbai jurisdiction.');

-- Customers (Mix of Intra-State Maharashtra B2B/B2C and Inter-State B2B)
INSERT INTO customers (id, name, company_name, gstin, email, phone, address, city, state, state_code, pincode) VALUES
  (1, 'Rohan Deshmukh', 'Sahyadri Digital Studio', '27AAACS5678G1Z2', 'accounts@sahyadridigital.in', '9820112233', '14, FC Road, Shivajinagar', 'Pune', 'Maharashtra', '27', '411004'),
  (2, 'Ananya Iyer', 'Kaveri Logistics LLP', '29AABCK9012H1ZJ', 'finance@kaverilogistics.in', '9845098765', '88, Indiranagar 100 Feet Road', 'Bengaluru', 'Karnataka', '29', '560038'),
  (3, 'Vikram Malhotra', 'Capital MedTech Pvt. Ltd.', '07AAACV3456J1Z6', 'procurement@capitalmedtech.in', '9811223344', '21, Nehru Place', 'New Delhi', 'Delhi', '07', '110019'),
  (4, 'Meera Patel', NULL, NULL, 'meera.patel@gmail.com', '9825011223', '7, Linking Road, Bandra West', 'Mumbai', 'Maharashtra', '27', '400050');

-- Suppliers (3 vendors: 1 intra-state Maharashtra, 2 inter-state)
INSERT INTO suppliers (id, name, gstin, phone, email, address, city, state, state_code, pincode) VALUES
  (1, 'TechSource India Distributors', '27AAACT1122M1ZH', '9820334455', 'sales@techsource.in', '210, Lamington Road, Grant Road', 'Mumbai', 'Maharashtra', '27', '400007'),
  (2, 'Deccan Paper & Print Mills', '29AAACS3344N1Z0', '9845112233', 'orders@deccanpaper.in', '45, Peenya Industrial Area', 'Bengaluru', 'Karnataka', '29', '560058'),
  (3, 'NorthStar Office Ergonomics', '07AAACN5566P1ZV', '9811445566', 'billing@northstaroffice.in', '78, Okhla Phase II', 'New Delhi', 'Delhi', '07', '110020');

-- Categories
INSERT INTO categories (id, name, description) VALUES
  (1, 'IT Hardware', 'Laptops, monitors, networking gear, and peripherals'),
  (2, 'Office Stationery', 'Paper reams, printer consumables, and desk supplies'),
  (3, 'Software & Licenses', 'Business software subscriptions and security suites'),
  (4, 'Office Furniture', 'Ergonomic chairs, desks, and storage units');

-- Products (Seeded with opening stock; subsequent seed invoices will deduct sold qty)
INSERT INTO products (id, category_id, sku, name, description, hsn_code, unit, purchase_price, selling_price, gst_rate, stock_qty, reorder_level, is_active) VALUES
  (1, 1, 'ITH-MON-24', '24-inch IPS Full HD Monitor', '24-inch anti-glare IPS office monitor with HDMI/DP', '85285200', 'PCS', 9200.00, 12500.00, 18.00, 25, 8, 1),
  (2, 1, 'ITH-KBD-01', 'Wireless Keyboard & Mouse Combo', '2.4GHz silent wireless keyboard and optical mouse', '84716090', 'SET', 950.00, 1500.00, 18.00, 40, 10, 1),
  (3, 2, 'OFF-PPR-A4', 'A4 Copier Paper 75 GSM (500 Sheets)', 'High-brightness multipurpose A4 printing paper ream', '48025690', 'REAM', 210.00, 320.00, 12.00, 100, 25, 1),
  (4, 2, 'OFF-TNR-88', 'Laser Printer Toner Cartridge 88A', 'Black monochrome laser toner cartridge (~1500 pages)', '84439959', 'PCS', 1400.00, 2200.00, 18.00, 6, 10, 1),
  (5, 3, 'SFT-AV-1YR', 'Endpoint Security License (1 Year)', 'Annual business antivirus & firewall license per seat', '998314', 'LIC', 700.00, 1200.00, 18.00, 50, 10, 1),
  (6, 4, 'FUR-CHR-02', 'Ergonomic Mesh Office Chair', 'Adjustable lumbar support mid-back mesh office chair', '94013000', 'PCS', 5400.00, 7800.00, 18.00, 4, 5, 1);

-- Record opening stock ledger entries matching initial products.stock_qty
INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes) VALUES
  (1, 25, 'OPENING', 'SEED', 1, 'Initial opening stock'),
  (2, 40, 'OPENING', 'SEED', 2, 'Initial opening stock'),
  (3, 100, 'OPENING', 'SEED', 3, 'Initial opening stock'),
  (4, 6, 'OPENING', 'SEED', 4, 'Initial opening stock'),
  (5, 50, 'OPENING', 'SEED', 5, 'Initial opening stock'),
  (6, 4, 'OPENING', 'SEED', 6, 'Initial opening stock');

-- Seed Invoices (Totals & status are computed automatically by triggers as items & payments insert)
INSERT INTO invoices (id, invoice_number, customer_id, created_by, invoice_date, due_date, supply_type, discount_amount, notes) VALUES
  (1, 'INV/2026-27/0001', 1, 1, '2026-10-15', '2026-10-30', 'INTRA_STATE', 0.00, 'B2B intra-state supply to Pune studio'),
  (2, 'INV/2026-27/0002', 2, 2, '2026-11-05', '2026-11-20', 'INTER_STATE', 500.00, 'Inter-state supply to Bengaluru office'),
  (3, 'INV/2026-27/0003', 3, 1, '2026-11-22', '2026-12-07', 'INTER_STATE', 0.00, 'Annual security licenses & toner supply'),
  (4, 'INV/2026-27/0004', 4, 2, '2026-12-02', '2026-12-17', 'INTRA_STATE', 0.00, 'Walk-in B2C purchase');

INSERT INTO invoice_sequences (prefix, fy, last_no) VALUES
  ('INV', '2026-27', 4);

-- Seed Invoice Items (Triggers auto-deduct stock, calculate GST split & update invoice totals)
INSERT INTO invoice_items (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate) VALUES
  -- Invoice 1 (INTRA_STATE): 2 Monitors @ 12500 (18%), 4 Wireless Combos @ 1500 (18%)
  (1, 1, 2, 12500.00, 0.00, 18.00),
  (1, 2, 4, 1500.00, 0.00, 18.00),
  -- Invoice 2 (INTER_STATE, Rs. 500.00 discount distributed proportionally):
  --   20 Paper Reams @ 320 (gross 6400.00, disc 145.45 -> taxable 6254.55, 12% IGST 750.55)
  --    2 Chairs @ 7800 (gross 15600.00, disc 354.55 -> taxable 15245.45, 18% IGST 2744.18)
  (2, 3, 20, 320.00, 145.45, 12.00),
  (2, 6, 2, 7800.00, 354.55, 18.00),
  -- Invoice 3 (INTER_STATE): 10 Licenses @ 1200 (18%), 2 Toners @ 2200 (18%)
  (3, 5, 10, 1200.00, 0.00, 18.00),
  (3, 4, 2, 2200.00, 0.00, 18.00),
  -- Invoice 4 (INTRA_STATE): 1 Monitor @ 12500 (18%), 5 Paper Reams @ 320 (12%)
  (4, 1, 1, 12500.00, 0.00, 18.00),
  (4, 3, 5, 320.00, 0.00, 12.00);

-- Seed Payments (Triggers auto-update invoices.paid_amount and invoices.status)
-- Invoice 1 total = 36580.00 -> Paid in full
INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by) VALUES
  (1, '2026-10-16', 20000.00, 'BANK_TRANSFER', 'NEFT-8841201', 'Advance payment received', 1),
  (1, '2026-10-25', 16580.00, 'UPI', 'UPI-6291044', 'Final settlement', 1),
-- Invoice 2 total = (6254.55 + 750.55) + (15245.45 + 2744.18) = 24994.73 -> Partial payment
  (2, '2026-11-10', 10000.00, 'BANK_TRANSFER', 'RTGS-551902', 'First installment', 2);
-- Invoice 3 and Invoice 4 remain UNPAID
