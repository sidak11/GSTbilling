-- ============================================================================
-- Idempotent Migration: Credit Notes Tables, Triggers & Views
-- Only needed for existing databases created prior to credit_notes support.
-- ============================================================================

USE gst_billing;

CREATE TABLE IF NOT EXISTS credit_notes (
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

CREATE TABLE IF NOT EXISTS credit_note_items (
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
