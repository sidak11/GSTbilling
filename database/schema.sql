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
DROP VIEW IF EXISTS v_monthly_gst;
DROP VIEW IF EXISTS v_outstanding;
DROP VIEW IF EXISTS v_low_stock;
DROP VIEW IF EXISTS v_low_stock_products;
DROP VIEW IF EXISTS v_gst_monthly_summary;
DROP VIEW IF EXISTS v_invoice_summary;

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
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_active (role, is_active)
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
  DECLARE v_discount DECIMAL(12,2) DEFAULT 0.00;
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

  SELECT discount_amount, paid_amount
    INTO v_discount, v_paid
    FROM invoices
   WHERE id = NEW.invoice_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = GREATEST(0.00, v_subtotal + v_tax - v_discount);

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
  DECLARE v_discount DECIMAL(12,2) DEFAULT 0.00;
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

  SELECT discount_amount, paid_amount
    INTO v_discount, v_paid
    FROM invoices
   WHERE id = NEW.invoice_id;

  SET v_tax = v_cgst + v_sgst + v_igst;
  SET v_total = GREATEST(0.00, v_subtotal + v_tax - v_discount);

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
  DECLARE v_discount DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_inv_status ENUM('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');

  SELECT discount_amount, paid_amount, status
    INTO v_discount, v_paid, v_inv_status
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
  SET v_total = GREATEST(0.00, v_subtotal + v_tax - v_discount);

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

-- Restore stock when an invoice is marked CANCELLED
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
END //

-- Validate payment amount against remaining invoice balance before insert
CREATE TRIGGER trg_payments_before_insert
BEFORE INSERT ON payments
FOR EACH ROW
BEGIN
  DECLARE v_total DECIMAL(12,2) DEFAULT 0.00;
  DECLARE v_paid DECIMAL(12,2) DEFAULT 0.00;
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

  IF (v_paid + NEW.amount) > v_total THEN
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

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM payments
   WHERE invoice_id = NEW.invoice_id;

  SELECT total_amount
    INTO v_total
    FROM invoices
   WHERE id = NEW.invoice_id;

  UPDATE invoices
     SET paid_amount = v_paid,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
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

  SELECT COALESCE(SUM(amount), 0.00)
    INTO v_paid
    FROM payments
   WHERE invoice_id = OLD.invoice_id;

  SELECT total_amount
    INTO v_total
    FROM invoices
   WHERE id = OLD.invoice_id;

  UPDATE invoices
     SET paid_amount = v_paid,
         status = CASE
                    WHEN status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN v_paid >= v_total AND v_total > 0.00 THEN 'PAID'
                    WHEN v_paid > 0.00 THEN 'PARTIAL'
                    ELSE 'UNPAID'
                  END
   WHERE id = OLD.invoice_id;
END //

DELIMITER ;

-- ============================================================================
-- VIEWS (3 Reporting & Dashboard Views)
-- ============================================================================

-- View 1: Comprehensive invoice summary with customer info & balance due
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
  ROUND(i.total_amount - i.paid_amount, 2) AS balance_due,
  i.status,
  u.full_name AS created_by_name,
  (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
FROM invoices i
INNER JOIN customers c ON c.id = i.customer_id
INNER JOIN users u ON u.id = i.created_by;

-- View 2: Monthly GST tax liability & revenue summary (excludes CANCELLED)
CREATE VIEW v_gst_monthly_summary AS
SELECT
  DATE_FORMAT(i.invoice_date, '%Y-%m') AS billing_month,
  i.supply_type,
  COUNT(i.id) AS invoice_count,
  ROUND(SUM(i.subtotal), 2) AS total_taxable_value,
  ROUND(SUM(i.cgst_amount), 2) AS total_cgst,
  ROUND(SUM(i.sgst_amount), 2) AS total_sgst,
  ROUND(SUM(i.igst_amount), 2) AS total_igst,
  ROUND(SUM(i.total_tax), 2) AS total_gst_collected,
  ROUND(SUM(i.total_amount), 2) AS gross_revenue,
  ROUND(SUM(i.paid_amount), 2) AS total_collected,
  ROUND(SUM(i.total_amount - i.paid_amount), 2) AS total_outstanding
FROM invoices i
WHERE i.status <> 'CANCELLED'
GROUP BY DATE_FORMAT(i.invoice_date, '%Y-%m'), i.supply_type;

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

-- View 4: Outstanding invoices with unpaid/partial balance due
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
  ROUND(i.total_amount - i.paid_amount, 2) AS balance_due,
  i.status
FROM invoices i
INNER JOIN customers c ON c.id = i.customer_id
WHERE i.status IN ('UNPAID', 'PARTIAL')
  AND (i.total_amount - i.paid_amount) > 0.00;

-- View 5: Monthly GST summary aggregated per billing month (excludes CANCELLED)
CREATE VIEW v_monthly_gst AS
SELECT
  DATE_FORMAT(i.invoice_date, '%Y-%m') AS billing_month,
  COUNT(i.id) AS invoice_count,
  ROUND(SUM(i.subtotal), 2) AS total_taxable_value,
  ROUND(SUM(i.cgst_amount), 2) AS total_cgst,
  ROUND(SUM(i.sgst_amount), 2) AS total_sgst,
  ROUND(SUM(i.igst_amount), 2) AS total_igst,
  ROUND(SUM(i.total_tax), 2) AS total_gst_collected,
  ROUND(SUM(i.total_amount), 2) AS gross_revenue,
  ROUND(SUM(i.paid_amount), 2) AS total_collected,
  ROUND(SUM(i.total_amount - i.paid_amount), 2) AS total_outstanding
FROM invoices i
WHERE i.status <> 'CANCELLED'
GROUP BY DATE_FORMAT(i.invoice_date, '%Y-%m');

-- ============================================================================
-- SEED DATA (Realistic Indian GST Billing Sample Data)
-- ============================================================================

-- Users (Placeholder admin seed user replaced/managed via backend/src/scripts/createAdmin.js)
INSERT INTO users (id, username, full_name, email, password_hash, role, is_active) VALUES
  (1, 'admin', 'Aarav Sharma', 'admin@gstbilling.in', '$2b$10$PLACEHOLDERSEEDHASHREPLACEBYCREATEADMINSCRIPT0000000000', 'admin', 1),
  (2, 'priya', 'Priya Nair', 'priya@gstbilling.in', '$2b$10$MP.JA28avj4N8giZlToWoeA09nMs/t9UGwl5tBab0Yw9Hdrvpn406', 'cashier', 1);

-- Business Settings (Seller registered in Maharashtra - State Code 27)
INSERT INTO business_settings (id, business_name, gstin, address, city, state, state_code, pincode, phone, email, invoice_prefix) VALUES
  (1, 'Apex Tech & Office Solutions Pvt. Ltd.', '27AABCA1234F1Z5', '402, Trade Center, Bandra Kurla Complex', 'Mumbai', 'Maharashtra', '27', '400051', '+91-22-40012345', 'billing@apextech.in', 'INV');

-- Customers (Mix of Intra-State Maharashtra B2B/B2C and Inter-State B2B)
INSERT INTO customers (id, name, company_name, gstin, email, phone, address, city, state, state_code, pincode) VALUES
  (1, 'Rohan Deshmukh', 'Sahyadri Digital Studio', '27AAACS5678G1Z2', 'accounts@sahyadridigital.in', '9820112233', '14, FC Road, Shivajinagar', 'Pune', 'Maharashtra', '27', '411004'),
  (2, 'Ananya Iyer', 'Kaveri Logistics LLP', '29AABCK9012H1Z8', 'finance@kaverilogistics.in', '9845098765', '88, Indiranagar 100 Feet Road', 'Bengaluru', 'Karnataka', '29', '560038'),
  (3, 'Vikram Malhotra', 'Capital MedTech Pvt. Ltd.', '07AAACV3456J1Z1', 'procurement@capitalmedtech.in', '9811223344', '21, Nehru Place', 'New Delhi', 'Delhi', '07', '110019'),
  (4, 'Meera Patel', NULL, NULL, 'meera.patel@gmail.com', '9825011223', '7, Linking Road, Bandra West', 'Mumbai', 'Maharashtra', '27', '400050');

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
  (1, 'INV-2026-0001', 1, 1, '2026-10-15', '2026-10-30', 'INTRA_STATE', 0.00, 'B2B intra-state supply to Pune studio'),
  (2, 'INV-2026-0002', 2, 2, '2026-11-05', '2026-11-20', 'INTER_STATE', 500.00, 'Inter-state supply to Bengaluru office'),
  (3, 'INV-2026-0003', 3, 1, '2026-11-22', '2026-12-07', 'INTER_STATE', 0.00, 'Annual security licenses & toner supply'),
  (4, 'INV-2026-0004', 4, 2, '2026-12-02', '2026-12-17', 'INTRA_STATE', 0.00, 'Walk-in B2C purchase');

-- Seed Invoice Items (Triggers auto-deduct stock, calculate GST split & update invoice totals)
INSERT INTO invoice_items (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate) VALUES
  -- Invoice 1 (INTRA_STATE): 2 Monitors @ 12500 (18%), 4 Wireless Combos @ 1500 (18%)
  (1, 1, 2, 12500.00, 0.00, 18.00),
  (1, 2, 4, 1500.00, 0.00, 18.00),
  -- Invoice 2 (INTER_STATE): 20 Paper Reams @ 320 (12%), 2 Chairs @ 7800 (18%)
  (2, 3, 20, 320.00, 0.00, 12.00),
  (2, 6, 2, 7800.00, 0.00, 18.00),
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
-- Invoice 2 total = (6400 + 768) + (15600 + 2808) - 500 = 25076.00 -> Partial payment
  (2, '2026-11-10', 10000.00, 'BANK_TRANSFER', 'RTGS-551902', 'First installment', 2);
-- Invoice 3 and Invoice 4 remain UNPAID
