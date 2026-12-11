-- ============================================================================
-- GST Billing & Inventory Management System - Verification & Test Queries
-- Target Database: gst_billing
--
-- How to run:
--   1. In phpMyAdmin: select `gst_billing`, open the SQL tab, paste sections
--      or upload this file, and click "Go".
--   2. In MySQL CLI:  mysql -u root gst_billing < database/test_queries.sql
--
-- Note: Negative trigger tests that intentionally raise SQLSTATE '45000'
-- errors are commented out so running this entire script top-to-bottom
-- completes without aborting. Uncomment and run them individually to verify.
-- ============================================================================

USE gst_billing;

-- ============================================================================
-- SECTION 1: BASIC SELECT QUERIES (Inspect Seeded Baseline)
-- ============================================================================

-- Expected: Returns 2 seeded users (1 admin, 1 cashier), excluding password_hash
SELECT id, username, full_name, email, role, is_active, created_at
  FROM users;

-- Expected: Returns 4 customers (3 B2B with GSTIN, 1 B2C with NULL GSTIN)
SELECT id, name, company_name, gstin, state, state_code
  FROM customers;

-- Expected: Returns 6 active products with current stock after seed invoice deductions
--   Product 1 (ITH-MON-24): 22 | Product 2 (ITH-KBD-01): 36 | Product 3 (OFF-PPR-A4): 75
--   Product 4 (OFF-TNR-88):  4 | Product 5 (SFT-AV-1YR): 40 | Product 6 (FUR-CHR-02):  2
SELECT id, sku, name, hsn_code, selling_price, gst_rate, stock_qty, reorder_level
  FROM products
 ORDER BY id;

-- Expected: Returns 4 seeded invoices with status PAID (1), PARTIAL (2), UNPAID (3, 4)
SELECT id, invoice_number, customer_id, supply_type, subtotal, total_tax, total_amount, paid_amount, status
  FROM invoices
 ORDER BY id;


-- ============================================================================
-- SECTION 2: VERIFY TRIGGERS (INVOICE + STOCK DEDUCTION + PAYMENTS)
-- ============================================================================

-- 2A. Check current stock of Product #2 (ITH-KBD-01) and Product #1 (ITH-MON-24) before insert
-- Expected: Product #1 stock_qty = 22, Product #2 stock_qty = 36
SELECT id, sku, name, stock_qty
  FROM products
 WHERE id IN (1, 2);

-- 2B. Insert a sample invoice by hand (for Customer #1, Intra-State Maharashtra, created by User #1)
-- Expected: 1 row inserted into `invoices` with subtotal = 0.00, total_amount = 0.00, status = 'UNPAID'
INSERT INTO invoices (invoice_number, customer_id, created_by, invoice_date, due_date, supply_type, discount_amount, notes)
VALUES ('INV/2026-27/9001', 1, 1, '2026-12-11', '2026-12-26', 'INTRA_STATE', 0.00, 'Manual verification test invoice');

SET @test_invoice_id = LAST_INSERT_ID();

-- 2C. Insert invoice_items by hand for the new invoice
-- Expected:
--   - `trg_invoice_items_before_insert` validates stock and computes taxable_amount, CGST, SGST, line_total
--   - `trg_invoice_items_after_insert` deducts stock (Product #1: 22 -> 21, Product #2: 36 -> 31),
--     logs two 'SALE' rows in `stock_movements`, and updates `invoices` totals:
--       Item 1: 1 x 12500.00 + 18% GST (9% CGST + 9% SGST) = 12500.00 + 1125.00 + 1125.00 = 14750.00
--       Item 2: 5 x  1500.00 + 18% GST (9% CGST + 9% SGST) =  7500.00 +  675.00 +  675.00 =  8850.00
--       Invoice total: subtotal = 20000.00, cgst = 1800.00, sgst = 1800.00, total_tax = 3600.00, total_amount = 23600.00
INSERT INTO invoice_items (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate)
VALUES
  (@test_invoice_id, 1, 1, 12500.00, 0.00, 18.00),
  (@test_invoice_id, 2, 5,  1500.00, 0.00, 18.00);

-- Confirm stock reduced via trigger
-- Expected: Product #1 stock_qty = 21, Product #2 stock_qty = 31
SELECT id, sku, name, stock_qty
  FROM products
 WHERE id IN (1, 2);

-- Confirm stock_movements recorded the automated SALE entries for @test_invoice_id
-- Expected: 2 rows with movement_type = 'SALE', change_qty = -1 and -5
SELECT id, product_id, change_qty, movement_type, reference_type, reference_id, notes
  FROM stock_movements
 WHERE reference_type = 'INVOICE' AND reference_id = @test_invoice_id;

-- Confirm invoice header totals and initial status
-- Expected: subtotal = 20000.00, cgst = 1800.00, sgst = 1800.00, total_amount = 23600.00, paid_amount = 0.00, status = 'UNPAID'
SELECT id, invoice_number, subtotal, cgst_amount, sgst_amount, igst_amount, total_tax, total_amount, paid_amount, status
  FROM invoices
 WHERE id = @test_invoice_id;

-- 2D. NEGATIVE TEST: Confirm inserting more than available stock raises 'Insufficient stock'
-- Product #4 (OFF-TNR-88) currently has stock_qty = 4. Requesting quantity = 99 must fail.
-- To test in phpMyAdmin or MySQL CLI, uncomment the INSERT below and execute it:
--
--   INSERT INTO invoice_items (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate)
--   VALUES (@test_invoice_id, 4, 99, 2200.00, 0.00, 18.00);
--
-- Expected Error: ERROR 1644 (45000): Insufficient stock
-- Expected Result: The INSERT is aborted and Product #4 stock_qty remains 4.

-- 2E. Insert a PARTIAL payment against the test invoice (10,000.00 out of 23,600.00)
-- Expected: `trg_payments_after_insert` sets paid_amount = 10000.00 and changes status from 'UNPAID' to 'PARTIAL'
INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
VALUES (@test_invoice_id, '2026-12-11', 10000.00, 'UPI', 'UPI-TEST-001', 'Partial installment payment', 1);

-- Expected: paid_amount = 10000.00, status = 'PARTIAL'
SELECT id, invoice_number, total_amount, paid_amount, status
  FROM invoices
 WHERE id = @test_invoice_id;

-- 2F. Insert the remaining balance as a FULL settlement payment (13,600.00)
-- Expected: `trg_payments_after_insert` sets paid_amount = 23600.00 and changes status from 'PARTIAL' to 'PAID'
INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
VALUES (@test_invoice_id, '2026-12-11', 13600.00, 'BANK_TRANSFER', 'NEFT-TEST-002', 'Final balance payment', 2);

-- Expected: paid_amount = 23600.00, status = 'PAID'
SELECT id, invoice_number, total_amount, paid_amount, status
  FROM invoices
 WHERE id = @test_invoice_id;


-- ============================================================================
-- SECTION 3: INSERT, UPDATE, AND DELETE EXAMPLES (CRUD + TRIGGER ROLLBACKS)
-- ============================================================================

-- 3A. INSERT a new B2C customer
-- Expected: 1 row inserted into `customers`
INSERT INTO customers (name, company_name, gstin, email, phone, address, city, state, state_code, pincode)
VALUES ('Siddharth Joshi', NULL, NULL, 'siddharth.j@example.com', '9890011223', '12, MG Road', 'Nagpur', 'Maharashtra', '27', '440001');

SET @test_customer_id = LAST_INSERT_ID();

-- 3B. UPDATE example 1: Update the new customer's email and phone
-- Expected: 1 row updated in `customers`
UPDATE customers
   SET email = 'siddharth.joshi@example.in',
       phone = '9890099887'
 WHERE id = @test_customer_id;

-- Expected: Shows updated email and phone for Siddharth Joshi
SELECT id, name, email, phone, city, state
  FROM customers
 WHERE id = @test_customer_id;

-- 3C. UPDATE example 2: Update quantity on an invoice item (Product #2 qty from 5 down to 3)
-- Note: First remove the second payment on @test_invoice_id so paid_amount doesn't exceed the reduced invoice total
-- Expected: Deleting the 13600.00 payment reverts @test_invoice_id back to paid_amount = 10000.00, status = 'PARTIAL'
DELETE FROM payments
 WHERE invoice_id = @test_invoice_id
   AND reference_number = 'NEFT-TEST-002';

-- Expected: paid_amount = 10000.00, status = 'PARTIAL'
SELECT id, invoice_number, total_amount, paid_amount, status
  FROM invoices
 WHERE id = @test_invoice_id;

-- Now update Product #2 quantity on @test_invoice_id from 5 to 3
-- Expected: `trg_invoice_items_after_update` restores +2 units to Product #2 (31 -> 33)
--           and reduces @test_invoice_id total_amount by 2 * 1500 * 1.18 = 3540.00 (23600.00 -> 20060.00)
UPDATE invoice_items
   SET quantity = 3
 WHERE invoice_id = @test_invoice_id
   AND product_id = 2;

-- Expected: Product #2 stock_qty = 33; Invoice total_amount = 20060.00
SELECT id, sku, stock_qty FROM products WHERE id = 2;
SELECT id, invoice_number, subtotal, total_tax, total_amount, paid_amount, status
  FROM invoices
 WHERE id = @test_invoice_id;

-- 3D. DELETE example: Delete the remaining test payment and test invoice item, then clean up test records
-- Expected: Deleting the 10000.00 payment reverts status to 'UNPAID' and paid_amount = 0.00
DELETE FROM payments WHERE invoice_id = @test_invoice_id;

-- Expected: Deleting the invoice items restores Product #1 (21 -> 22) and Product #2 (33 -> 36)
DELETE FROM invoice_items WHERE invoice_id = @test_invoice_id;

-- Expected: Product #1 stock_qty = 22, Product #2 stock_qty = 36 (back to baseline)
SELECT id, sku, stock_qty FROM products WHERE id IN (1, 2);

-- Clean up the test invoice and test customer (and test stock_movements for clean baseline)
DELETE FROM stock_movements WHERE reference_type = 'INVOICE' AND reference_id = @test_invoice_id;
DELETE FROM invoices WHERE id = @test_invoice_id;
DELETE FROM customers WHERE id = @test_customer_id;


-- ============================================================================
-- SECTION 4: JOIN QUERIES
-- ============================================================================

-- 4A. Multi-table INNER JOIN: Detailed line-item breakdown with customer and product category
-- Expected: Returns 8 rows (all line items across invoices INV/2026-27/0001..0004)
SELECT
  i.invoice_number,
  i.invoice_date,
  c.name AS customer_name,
  COALESCE(c.company_name, 'Individual (B2C)') AS customer_company,
  cat.name AS category_name,
  p.sku,
  p.name AS product_name,
  p.hsn_code,
  ii.quantity,
  ii.unit_price,
  ii.taxable_amount,
  ii.cgst_amount,
  ii.sgst_amount,
  ii.igst_amount,
  ii.line_total
FROM invoice_items ii
INNER JOIN invoices i ON i.id = ii.invoice_id
INNER JOIN customers c ON c.id = i.customer_id
INNER JOIN products p ON p.id = ii.product_id
INNER JOIN categories cat ON cat.id = p.category_id
ORDER BY i.invoice_date, i.id, ii.id;

-- 4B. LEFT JOIN: Show all products and their total units sold & revenue (including 0 if unsold)
-- Expected: Returns all 6 products with aggregated units sold and revenue
SELECT
  p.id,
  p.sku,
  p.name AS product_name,
  p.stock_qty AS current_stock,
  COALESCE(SUM(CASE WHEN i.id IS NOT NULL THEN ii.quantity ELSE 0 END), 0) AS total_units_sold,
  COALESCE(ROUND(SUM(CASE WHEN i.id IS NOT NULL THEN ii.line_total ELSE 0.00 END), 2), 0.00) AS total_sales_value
FROM products p
LEFT JOIN invoice_items ii ON ii.product_id = p.id
LEFT JOIN invoices i ON i.id = ii.invoice_id AND i.status <> 'CANCELLED'
GROUP BY p.id, p.sku, p.name, p.stock_qty
ORDER BY total_sales_value DESC;


-- ============================================================================
-- SECTION 5: AGGREGATE FUNCTIONS AND GROUP BY
-- ============================================================================

-- 5A. Customer revenue & outstanding balance summary
-- Expected: Returns 4 customers ranked by total billed amount with paid & pending amounts
SELECT
  c.id AS customer_id,
  c.name AS customer_name,
  c.state,
  COUNT(i.id) AS total_invoices,
  ROUND(SUM(i.subtotal), 2) AS total_taxable,
  ROUND(SUM(i.total_tax), 2) AS total_gst,
  ROUND(SUM(i.total_amount), 2) AS total_billed,
  ROUND(SUM(i.paid_amount), 2) AS total_paid,
  ROUND(SUM(i.total_amount - i.paid_amount), 2) AS outstanding_balance
FROM customers c
INNER JOIN invoices i ON i.customer_id = c.id
WHERE i.status <> 'CANCELLED'
GROUP BY c.id, c.name, c.state
HAVING total_billed > 0
ORDER BY total_billed DESC;

-- 5B. Category-wise sales & GST breakdown (useful for Recharts dashboard bar/pie charts)
-- Expected: Returns 4 categories with units sold, taxable sales, GST collected, and average unit price
SELECT
  cat.name AS category_name,
  COUNT(DISTINCT ii.invoice_id) AS invoices_with_category,
  SUM(ii.quantity) AS units_sold,
  ROUND(AVG(ii.unit_price), 2) AS avg_unit_price,
  ROUND(SUM(ii.taxable_amount), 2) AS taxable_sales,
  ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS gst_collected,
  ROUND(SUM(ii.line_total), 2) AS gross_sales
FROM categories cat
INNER JOIN products p ON p.category_id = cat.id
INNER JOIN invoice_items ii ON ii.product_id = p.id
INNER JOIN invoices i ON i.id = ii.invoice_id
WHERE i.status <> 'CANCELLED'
GROUP BY cat.id, cat.name
ORDER BY gross_sales DESC;

-- 5C. Payment collection summary grouped by payment method
-- Expected: Returns payment counts and totals for BANK_TRANSFER (30000.00) and UPI (16580.00)
SELECT
  payment_method,
  COUNT(*) AS transaction_count,
  ROUND(SUM(amount), 2) AS total_received,
  MIN(payment_date) AS first_payment_date,
  MAX(payment_date) AS latest_payment_date
FROM payments
GROUP BY payment_method
ORDER BY total_received DESC;


-- ============================================================================
-- SECTION 6: SUBQUERIES
-- ============================================================================

-- 6A. Invoices whose total_amount is above the overall average invoice value
-- Expected: Returns INV/2026-27/0001 (36580.00) and INV/2026-27/0002 (24994.73), since avg is ~24367.18
SELECT
  invoice_number,
  invoice_date,
  total_amount,
  status
FROM invoices
WHERE status <> 'CANCELLED'
  AND total_amount > (
    SELECT AVG(total_amount)
      FROM invoices
     WHERE status <> 'CANCELLED'
  )
ORDER BY total_amount DESC;

-- 6B. Customers who currently have at least one UNPAID or PARTIAL invoice (EXISTS subquery)
-- Expected: Returns Customers 2 (Ananya Iyer), 3 (Vikram Malhotra), and 4 (Meera Patel)
SELECT id, name, company_name, phone, email
  FROM customers c
 WHERE EXISTS (
   SELECT 1
     FROM invoices i
    WHERE i.customer_id = c.id
      AND i.status IN ('UNPAID', 'PARTIAL')
 );

-- 6C. Products with total units sold above the average units sold per product (nested aggregate subquery)
-- Expected: Returns products with high sales volume (e.g., A4 Copier Paper: 25 units, Endpoint Security License: 10 units)
SELECT
  p.id,
  p.sku,
  p.name,
  COALESCE(SUM(ii.quantity), 0) AS units_sold
FROM products p
LEFT JOIN invoice_items ii ON ii.product_id = p.id
GROUP BY p.id, p.sku, p.name
HAVING COALESCE(SUM(ii.quantity), 0) > (
  SELECT AVG(product_qty)
    FROM (
      SELECT COALESCE(SUM(ii2.quantity), 0) AS product_qty
        FROM products p2
        LEFT JOIN invoice_items ii2 ON ii2.product_id = p2.id
       GROUP BY p2.id
    ) AS product_sales
)
ORDER BY units_sold DESC;


-- ============================================================================
-- SECTION 7: SELECT FROM ALL THREE VIEWS
-- ============================================================================

-- View 1: Comprehensive invoice summary with customer details & balance due
-- Expected: Returns all 4 seeded invoices with customer_name, GST split, total_amount, paid_amount, balance_due, and item_count
SELECT *
  FROM v_invoice_summary
 ORDER BY invoice_date DESC, invoice_id DESC;

-- View 2: Monthly GST tax & revenue breakdown (GSTR summary / dashboard chart data)
-- Expected: Returns 3 rows grouped by billing_month & supply_type:
--   2026-12 INTRA_STATE (1 invoice), 2026-11 INTER_STATE (2 invoices), 2026-10 INTRA_STATE (1 invoice)
SELECT *
  FROM v_gst_monthly_summary
 ORDER BY billing_month DESC, supply_type;

-- View 3: Low-stock & out-of-stock active products needing reorder
-- Expected: Returns 2 low-stock products from seed data:
--   OFF-TNR-88 (stock_qty = 4, reorder_level = 10, shortage_qty = 6, stock_status = 'LOW_STOCK')
--   FUR-CHR-02 (stock_qty = 2, reorder_level = 5,  shortage_qty = 3, stock_status = 'LOW_STOCK')
SELECT *
  FROM v_low_stock_products
 ORDER BY shortage_qty DESC;


-- ============================================================================
-- SECTION 8: STAFF MANAGEMENT VIEWS (v_staff_summary & v_staff_sales_log)
-- ============================================================================

-- 8A. Summary of all cashier staff members (includes staff with 0 sales via LEFT JOIN)
-- Expected: Returns one row per user with role = 'cashier', showing total_invoices,
--           total_sales (excluding CANCELLED), last_sale_date, is_active, and created_by
SELECT user_id, full_name, username, phone, email, is_active, created_by,
       total_invoices, total_sales, last_sale_date
  FROM v_staff_summary
 ORDER BY total_sales DESC, user_id ASC;

-- 8B. Filter active staff members only
-- Expected: Returns active cashier accounts (is_active = 1)
SELECT user_id, full_name, username, total_invoices, total_sales
  FROM v_staff_summary
 WHERE is_active = 1;

-- 8C. Detailed item-level sales log across all staff (includes CANCELLED invoices)
-- Expected: Returns one row per invoice_item with invoice_no, status, staff_full_name,
--           customer_name, product_name, quantity, line_total, and grand_total
SELECT invoice_id, invoice_no, invoice_date, status, user_id, staff_full_name,
       customer_id, customer_name, product_name, quantity, line_total, grand_total
  FROM v_staff_sales_log
 ORDER BY invoice_date DESC, invoice_id DESC
 LIMIT 20;

-- 8D. Filter staff sales log for a specific staff member and exclude cancelled invoices
-- Expected: Returns only non-cancelled line items billed by cashier user_id = 2 (Priya Nair)
SELECT invoice_no, invoice_date, status, customer_name, product_name, quantity, line_total, grand_total
  FROM v_staff_sales_log
 WHERE user_id = 2
   AND status <> 'CANCELLED'
 ORDER BY invoice_date DESC, invoice_id DESC;
