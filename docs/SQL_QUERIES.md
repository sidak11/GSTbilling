# 30 SQL Queries Used in the Project

Below are 30 production SQL queries used across the backend controllers, `backend/src/queries/reports.sql.js`, and database views (`database/schema.sql`), categorized by **JOINs**, **GROUP BY & Aggregates**, **Subqueries**, **Views**, **Credit Notes & Net GST**, **Audit Logs**, **Purchases & Input Tax Credit (ITC)**, and **GSTR Filing & Receivables Ageing Reports**.

---

## A. JOIN Queries

### 1. Products List with Category Name (`INNER JOIN`)
**Source:** `backend/src/controllers/productController.js` (`GET /api/products`)
```sql
SELECT p.*,
       c.name AS category_name,
       (p.stock_qty <= p.reorder_level) AS is_low_stock
  FROM products p
 INNER JOIN categories c ON c.id = p.category_id
 WHERE (p.name LIKE ? OR p.hsn_code LIKE ? OR p.sku LIKE ?)
 ORDER BY p.id DESC;
```
**Explanation:** Joins `products` with `categories` to display the human-readable `category_name`, flags low-stock items, and supports searching by product name, HSN code, or SKU.

### 2. Categories with Product Count (`LEFT JOIN` + `GROUP BY`)
**Source:** `backend/src/controllers/categoryController.js` (`GET /api/categories`)
```sql
SELECT c.*, COUNT(p.id) AS product_count
  FROM categories c
  LEFT JOIN products p ON p.category_id = c.id
 GROUP BY c.id
 ORDER BY c.name ASC;
```
**Explanation:** Uses a `LEFT JOIN` so categories with zero products still appear with `product_count = 0`.

### 3. Invoice Line Items with Product Details (`INNER JOIN`)
**Source:** `backend/src/controllers/invoiceController.js` (`GET /api/invoices/:id`)
```sql
SELECT ii.*, p.sku, p.name AS product_name, p.hsn_code, p.unit
  FROM invoice_items ii
 INNER JOIN products p ON p.id = ii.product_id
 WHERE ii.invoice_id = ?
 ORDER BY ii.id ASC;
```
**Explanation:** Fetches each billed line item along with the product's SKU, name, HSN code, and unit for the invoice detail page and PDF generation.

### 4. Payments History with Invoice, Customer & Staff Details (Multi-Table `INNER JOIN`)
**Source:** `backend/src/controllers/paymentController.js` (`GET /api/payments`)
```sql
SELECT p.*,
       p.payment_method AS mode,
       p.payment_date AS paid_on,
       i.invoice_number,
       i.total_amount AS invoice_total,
       i.status AS invoice_status,
       c.name AS customer_name,
       u.full_name AS recorded_by_name
  FROM payments p
 INNER JOIN invoices i ON i.id = p.invoice_id
 INNER JOIN customers c ON c.id = i.customer_id
 INNER JOIN users u ON u.id = p.recorded_by
 ORDER BY p.payment_date DESC, p.id DESC;
```
**Explanation:** Combines four tables (`payments`, `invoices`, `customers`, `users`) to present complete payment receipts with customer and staff context.

### 5. Stock Movement Audit History (`INNER JOIN`)
**Source:** `backend/src/controllers/inventoryController.js` (`GET /api/inventory/movements`)
```sql
SELECT sm.*, p.sku, p.name AS product_name, p.unit
  FROM stock_movements sm
 INNER JOIN products p ON p.id = sm.product_id
 ORDER BY sm.created_at DESC, sm.id DESC
 LIMIT 100;
```
**Explanation:** Retrieves the inventory audit log (`OPENING`, `PURCHASE`, `SALE`, `RETURN`, `ADJUSTMENT`) paired with product metadata.

---

## B. Aggregate Functions & `GROUP BY` Queries

### 6. Top 5 Products by Revenue (`SUM`, `GROUP BY`, `ORDER BY`, `LIMIT`)
**Source:** `backend/src/queries/reports.sql.js` (`DASHBOARD_TOP_PRODUCTS_SQL`)
```sql
SELECT p.id AS product_id,
       p.sku,
       p.name AS product_name,
       SUM(ii.quantity) AS units_sold,
       ROUND(SUM(ii.line_total), 2) AS total_revenue
  FROM invoice_items ii
 INNER JOIN invoices i ON i.id = ii.invoice_id
 INNER JOIN products p ON p.id = ii.product_id
 WHERE i.status <> 'CANCELLED'
 GROUP BY p.id, p.sku, p.name
 ORDER BY total_revenue DESC
 LIMIT 5;
```
**Explanation:** Powers the Dashboard BarChart by aggregating total units and gross revenue per product while excluding cancelled invoices.

### 7. Customer-wise Sales & Outstanding Report (`COUNT`, `SUM`, `GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`buildCustomerSalesReportSql`)
```sql
SELECT c.id AS customer_id,
       c.name AS customer_name,
       COALESCE(c.company_name, 'Individual (B2C)') AS company_name,
       COALESCE(c.gstin, 'Unregistered') AS gstin,
       COUNT(i.id) AS invoice_count,
       ROUND(SUM(i.subtotal), 2) AS taxable_value,
       ROUND(SUM(i.total_tax), 2) AS total_gst,
       ROUND(SUM(i.total_amount), 2) AS total_billed,
       ROUND(SUM(i.paid_amount), 2) AS total_paid,
       ROUND(SUM(i.total_amount - i.paid_amount), 2) AS outstanding_balance
  FROM customers c
 INNER JOIN invoices i ON i.customer_id = c.id
 WHERE i.status <> 'CANCELLED'
 GROUP BY c.id, c.name, c.company_name, c.gstin, c.state, c.state_code
 ORDER BY total_billed DESC;
```
**Explanation:** Summarizes invoice count, taxable turnover, GST, collections, and pending dues per customer.

### 8. Product-wise Sales Report (`SUM`, `GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`buildProductSalesReportSql`)
```sql
SELECT p.id AS product_id,
       p.sku,
       p.name AS product_name,
       cat.name AS category_name,
       p.hsn_code,
       SUM(ii.quantity) AS units_sold,
       ROUND(SUM(ii.taxable_amount), 2) AS taxable_sales,
       ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_gst,
       ROUND(SUM(ii.line_total), 2) AS total_revenue
  FROM invoice_items ii
 INNER JOIN invoices i ON i.id = ii.invoice_id
 INNER JOIN products p ON p.id = ii.product_id
 INNER JOIN categories cat ON cat.id = p.category_id
 WHERE i.status <> 'CANCELLED'
 GROUP BY p.id, p.sku, p.name, cat.name, p.hsn_code, p.gst_rate, p.stock_qty
 ORDER BY total_revenue DESC;
```
**Explanation:** Breaks down product performance across categories with units sold, taxable sales, GST collected, and total revenue.

### 9. Today's & Current Month's Sales KPIs (`COUNT`, `COALESCE`, `SUM`)
**Source:** `backend/src/queries/reports.sql.js` (`DASHBOARD_TODAY_SALES_SQL`, `DASHBOARD_MONTH_SALES_SQL`)
```sql
SELECT COUNT(*) AS month_invoices,
       COALESCE(ROUND(SUM(total_amount), 2), 0.00) AS month_sales
  FROM invoices
 WHERE status <> 'CANCELLED'
   AND DATE_FORMAT(invoice_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m');
```
**Explanation:** Computes current month sales safely with `COALESCE(..., 0.00)` so empty periods return `0.00` instead of `NULL`.

---

## C. Subqueries

### 10. Customers List with Invoice Count (Correlated Scalar Subquery)
**Source:** `backend/src/controllers/customerController.js` (`GET /api/customers`)
```sql
SELECT c.*,
       (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.id) AS invoice_count
  FROM customers c
 ORDER BY c.id DESC;
```
**Explanation:** Attaches each customer's invoice count using a correlated scalar subquery without needing a `GROUP BY` across all customer columns.

### 11. Invoices List with Item Count (Correlated Subquery)
**Source:** `backend/src/controllers/invoiceController.js` (`GET /api/invoices`)
```sql
SELECT i.*,
       c.name AS customer_name,
       (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
  FROM invoices i
 INNER JOIN customers c ON c.id = i.customer_id
 INNER JOIN users u ON u.id = i.created_by
 ORDER BY i.invoice_date DESC, i.id DESC;
```
**Explanation:** Computes the number of line items per invoice inline for the invoices list table.

### 12. Above-Average Sales Products (Nested Derived-Table Subquery)
**Source:** `database/test_queries.sql` (Section 6C)
```sql
SELECT p.id, p.sku, p.name,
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
);
```
**Explanation:** Compares each product's total sold quantity against the average units sold across all products using a derived-table subquery.

---

## D. SQL Views

### 13. Monthly GST Summary View (`v_monthly_gst`)
**Source:** `database/schema.sql` & `backend/src/queries/reports.sql.js` (`GET /api/reports/gst-summary`)
```sql
SELECT billing_month, invoice_count, total_taxable_value,
       total_cgst, total_sgst, total_igst,
       total_gst_collected, gross_revenue, total_collected, total_outstanding
  FROM v_monthly_gst
 WHERE billing_month >= DATE_FORMAT(?, '%Y-%m')
   AND billing_month <= DATE_FORMAT(?, '%Y-%m')
 ORDER BY billing_month DESC;
```
**Explanation:** Queries the `v_monthly_gst` view (which aggregates non-cancelled invoices per `YYYY-MM`) with optional date-range filters for GSTR reporting and the Dashboard LineChart.

### 14. Outstanding Dues View (`v_outstanding`)
**Source:** `database/schema.sql` & `backend/src/controllers/paymentController.js` (`POST /api/payments`, `GET /api/payments/outstanding`)
```sql
SELECT invoice_id, invoice_number, balance_due, status
  FROM v_outstanding
 WHERE invoice_id = ?
 LIMIT 1;
```
**Explanation:** Validates before inserting a payment that the invoice is open (`UNPAID` or `PARTIAL`) and that the payment amount does not exceed `balance_due`.

### 15. Low Stock Alerts View (`v_low_stock`)
**Source:** `database/schema.sql` & `backend/src/controllers/inventoryController.js` (`GET /api/inventory/low-stock`)
```sql
SELECT *
  FROM v_low_stock
 ORDER BY shortage_qty DESC, product_name ASC;
```
**Explanation:** Returns all active products whose `stock_qty <= reorder_level` along with `shortage_qty` and `stock_status` (`LOW_STOCK` or `OUT_OF_STOCK`).

---

## E. Credit Notes & Net GST Queries

### 16. Credit Notes List with Original Invoice, Customer & Issuer (`INNER JOIN`)
**Source:** `backend/src/controllers/creditNoteController.js` (`GET /api/credit-notes`)
```sql
SELECT cn.*,
       i.invoice_number,
       i.supply_type,
       c.name AS customer_name,
       c.company_name AS customer_company,
       u.full_name AS created_by_name,
       (SELECT COUNT(*) FROM credit_note_items cni WHERE cni.credit_note_id = cn.id) AS item_count
  FROM credit_notes cn
 INNER JOIN invoices i ON i.id = cn.invoice_id
 INNER JOIN customers c ON c.id = cn.customer_id
 INNER JOIN users u ON u.id = cn.created_by
 ORDER BY cn.note_date DESC, cn.id DESC;
```
**Explanation:** Joins `credit_notes`, `invoices`, `customers`, and `users` to display issued credit notes alongside the referenced tax invoice, customer, and staff issuer.

### 17. Remaining Returnable Quantity per Invoice Line (`COALESCE` + `SUM`)
**Source:** `backend/src/controllers/invoiceController.js` (`GET /api/invoices/:id`) & `creditNoteController.js`
```sql
SELECT ii.id,
       ii.product_id,
       p.name AS product_name,
       ii.quantity AS billed_qty,
       COALESCE(SUM(cni.quantity), 0) AS returned_qty,
       (ii.quantity - COALESCE(SUM(cni.quantity), 0)) AS remaining_returnable_qty
  FROM invoice_items ii
 INNER JOIN products p ON p.id = ii.product_id
  LEFT JOIN credit_note_items cni ON cni.invoice_item_id = ii.id
 WHERE ii.invoice_id = ?
 GROUP BY ii.id, ii.product_id, p.name, ii.quantity
 ORDER BY ii.id ASC;
```
**Explanation:** Aggregates previously credited quantities per billed line item so both UI and database triggers prevent returning more units than originally invoiced.

### 18. Net Monthly GST Summary Subtracting Credit Notes (`UNION ALL` View)
**Source:** `database/schema.sql` (`v_gst_monthly_summary` & `v_monthly_gst`)
```sql
SELECT billing_month,
       invoice_count,
       total_taxable_value,
       total_cgst,
       total_sgst,
       total_igst,
       total_gst_collected,
       gross_revenue,
       total_collected,
       total_outstanding
  FROM v_monthly_gst
 ORDER BY billing_month DESC;
```
**Explanation:** Aggregates `v_gst_monthly_summary`, which unions non-cancelled invoices (`+`) and credit notes (`-`) grouped by the month each document was issued so sales returns reduce taxable turnover and GST liability in the credit note's issue month.

---

## F. Audit Log Queries

### 19. Paginated Audit Logs with User Attribution (`LEFT JOIN`)
**Source:** `backend/src/controllers/auditLogController.js` (`GET /api/audit-logs`)
```sql
SELECT a.id,
       a.table_name,
       a.record_id,
       a.action,
       a.old_values,
       a.new_values,
       a.changed_by,
       u.username AS changed_by_username,
       u.full_name AS changed_by_name,
       a.changed_at
  FROM audit_logs a
  LEFT JOIN users u ON u.id = a.changed_by
 ORDER BY a.id DESC
 LIMIT ? OFFSET ?;
```
**Explanation:** Uses a `LEFT JOIN` to attach the acting user's username and full name when `@app_user_id` was set by `db.withUser()`, while still returning system/seed entries where `changed_by IS NULL`.

### 20. Full Change History for a Specific Product or Record
**Source:** `database/schema.sql` (`idx_audit_logs_table_record`) & `GET /api/audit-logs?table_name=products&record_id=?`
```sql
SELECT a.id,
       a.action,
       a.old_values,
       a.new_values,
       u.username AS changed_by_username,
       a.changed_at
  FROM audit_logs a
  LEFT JOIN users u ON u.id = a.changed_by
 WHERE a.table_name = 'products'
   AND a.record_id = ?
 ORDER BY a.changed_at DESC, a.id DESC;
```
**Explanation:** Uses the composite index `(table_name, record_id)` to trace every `INSERT`, `UPDATE` (such as price or stock changes), and `DELETE` for a single record.

### 21. Audit Activity Summary Grouped by Table & Action (`COUNT`, `GROUP BY`)
**Source:** `audit_logs` reporting query
```sql
SELECT table_name,
       action,
       COUNT(*) AS event_count,
       MAX(changed_at) AS last_event_at
  FROM audit_logs
 GROUP BY table_name, action
 ORDER BY event_count DESC, table_name ASC;
```
**Explanation:** Summarizes how many inserts, updates, and deletes occurred per audited table along with the most recent change timestamp.

---

## G. Purchases & Input Tax Credit (ITC) Queries

### 22. Paginated Purchases List with Supplier & Balance Due (`INNER JOIN`)
**Source:** `backend/src/controllers/purchaseController.js` (`GET /api/purchases`)
```sql
SELECT p.*,
       (p.supply_type = 'INTER_STATE') AS is_interstate,
       GREATEST(0.00, ROUND(p.total_amount - p.paid_amount, 2)) AS balance_due,
       s.name AS supplier_name,
       s.gstin AS supplier_gstin,
       s.state_code AS supplier_state_code,
       u.full_name AS created_by_name,
       (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
  FROM purchases p
 INNER JOIN suppliers s ON s.id = p.supplier_id
 INNER JOIN users u ON u.id = p.created_by
 ORDER BY p.purchase_date DESC, p.id DESC
 LIMIT ? OFFSET ?;
```
**Explanation:** Joins `purchases` with `suppliers` and `users` and calculates remaining vendor payable (`balance_due`).

### 23. Monthly Input Tax Credit Summary (`v_input_tax_credit`)
**Source:** `database/schema.sql` & `backend/src/queries/reports.sql.js` (`GET /api/reports/itc-summary`)
```sql
SELECT billing_month,
       purchase_count,
       total_taxable_value,
       total_itc_cgst,
       total_itc_sgst,
       total_itc_igst,
       total_itc,
       total_purchase_value,
       total_paid
  FROM v_input_tax_credit
 ORDER BY billing_month DESC;
```
**Explanation:** Aggregates eligible monthly Input Tax Credit (`CGST`, `SGST`, `IGST`, and total ITC) across recorded inward purchase bills.

### 24. Supplier Outstanding Payables Summary (`GROUP BY`)
**Source:** `suppliers` & `purchases` aggregation
```sql
SELECT s.id AS supplier_id,
       s.name AS supplier_name,
       s.gstin,
       COUNT(p.id) AS purchase_count,
       ROUND(SUM(p.total_amount), 2) AS total_purchased,
       ROUND(SUM(p.paid_amount), 2) AS total_paid,
       ROUND(SUM(p.total_amount - p.paid_amount), 2) AS payable_balance
  FROM suppliers s
 INNER JOIN purchases p ON p.supplier_id = s.id
 GROUP BY s.id, s.name, s.gstin
 ORDER BY payable_balance DESC;
```
**Explanation:** Summarizes vendor purchase volume, settled payments, and pending payables per supplier.

---

## H. GSTR Filing & Receivables Ageing Reports

### 25. GSTR-1 B2B Register (Rate-wise per Invoice) (`GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/gstr1-b2b`)
```sql
SELECT i.id AS invoice_id,
       c.gstin,
       c.name AS customer_name,
       COALESCE(c.company_name, c.name) AS company_name,
       i.invoice_number,
       i.invoice_date,
       CONCAT(c.state_code, '-', c.state) AS place_of_supply,
       i.supply_type,
       ii.gst_rate,
       ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
       ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
       ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
       ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
       ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
       ROUND(SUM(ii.line_total), 2) AS rate_invoice_value,
       i.total_amount AS invoice_value
  FROM invoices i
 INNER JOIN customers c ON c.id = i.customer_id
 INNER JOIN invoice_items ii ON ii.invoice_id = i.id
 WHERE i.status <> 'CANCELLED'
   AND c.gstin IS NOT NULL
   AND TRIM(c.gstin) <> ''
   AND i.invoice_date >= ?
   AND i.invoice_date <= ?
 GROUP BY i.id, c.gstin, c.name, c.company_name, i.invoice_number, i.invoice_date,
          c.state_code, c.state, i.supply_type, ii.gst_rate, i.total_amount
 ORDER BY i.invoice_date DESC, i.id DESC, ii.gst_rate ASC;
```
**Explanation:** Lists every active invoice issued to a GST-registered buyer (`c.gstin IS NOT NULL`). Because Indian GSTR-1 Table 4 reports multi-slab invoices slab by slab, line items are grouped by `(invoice_id, gst_rate)` to show taxable value, Place of Supply (`state_code-state`), and rate-wise CGST/SGST/IGST.

### 26. GSTR-1 B2C Summary (Grouped by State & GST Rate) (`COUNT(DISTINCT)`, `GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/gstr1-b2c`)
```sql
SELECT CONCAT(c.state_code, '-', c.state) AS place_of_supply,
       c.state_code,
       c.state,
       i.supply_type,
       ii.gst_rate,
       COUNT(DISTINCT i.id) AS invoice_count,
       ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
       ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
       ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
       ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
       ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
       ROUND(SUM(ii.line_total), 2) AS total_value
  FROM invoices i
 INNER JOIN customers c ON c.id = i.customer_id
 INNER JOIN invoice_items ii ON ii.invoice_id = i.id
 WHERE i.status <> 'CANCELLED'
   AND (c.gstin IS NULL OR TRIM(c.gstin) = '')
   AND i.invoice_date >= ?
   AND i.invoice_date <= ?
 GROUP BY c.state_code, c.state, i.supply_type, ii.gst_rate
 ORDER BY c.state_code ASC, ii.gst_rate ASC;
```
**Explanation:** Combines all sales to unregistered customers (no GSTIN) by Place of Supply (state) and GST slab rate, matching GSTR-1 Table 7 reporting where individual customer bills are consolidated.

### 27. HSN-wise Outward Summary (`GROUP_CONCAT`, `GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/hsn-summary`)
```sql
SELECT p.hsn_code,
       GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR '; ') AS description,
       p.unit AS uqc_unit,
       ii.gst_rate,
       SUM(ii.quantity) AS total_quantity,
       ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
       ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
       ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
       ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
       ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
       ROUND(SUM(ii.line_total), 2) AS total_value
  FROM invoice_items ii
 INNER JOIN invoices i ON i.id = ii.invoice_id
 INNER JOIN products p ON p.id = ii.product_id
 WHERE i.status <> 'CANCELLED'
   AND i.invoice_date >= ?
   AND i.invoice_date <= ?
 GROUP BY p.hsn_code, p.unit, ii.gst_rate
 ORDER BY taxable_value DESC, p.hsn_code ASC, ii.gst_rate ASC;
```
**Explanation:** Summarizes quantities sold (with UQC unit from `products.unit`), taxable value, and CGST/SGST/IGST per HSN/SAC code and GST slab rate for GSTR-1 Table 12.

### 28. Credit Notes Register (`INNER JOIN`)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/credit-notes`)
```sql
SELECT cn.id,
       cn.credit_note_number,
       cn.note_date,
       inv.invoice_number,
       inv.invoice_date,
       c.name AS customer_name,
       COALESCE(c.gstin, 'Unregistered') AS gstin,
       CONCAT(c.state_code, '-', c.state) AS place_of_supply,
       inv.supply_type,
       cn.reason,
       cn.subtotal,
       cn.cgst_amount,
       cn.sgst_amount,
       cn.igst_amount,
       cn.total_tax,
       cn.total_amount,
       u.full_name AS created_by_name
  FROM credit_notes cn
 INNER JOIN invoices inv ON inv.id = cn.invoice_id
 INNER JOIN customers c ON c.id = cn.customer_id
 INNER JOIN users u ON u.id = cn.created_by
 WHERE inv.status <> 'CANCELLED'
   AND cn.note_date >= ?
   AND cn.note_date <= ?
 ORDER BY cn.note_date DESC, cn.id DESC;
```
**Explanation:** Produces an audit register of all GST credit notes issued for sales returns, linked to their original invoice, buyer GSTIN, Place of Supply, and reversed tax split.

### 29. GSTR-3B Monthly Tax Liability & Net Payable Summary (`UNION ALL`, `GROUP BY`)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/gstr3b-summary`)
```sql
SELECT m.billing_month,
       ROUND(SUM(m.outward_taxable - m.cn_taxable), 2) AS net_outward_taxable,
       ROUND(SUM(m.out_cgst - m.cn_cgst), 2) AS output_cgst,
       ROUND(SUM(m.out_sgst - m.cn_sgst), 2) AS output_sgst,
       ROUND(SUM(m.out_igst - m.cn_igst), 2) AS output_igst,
       ROUND(SUM(m.out_tax - m.cn_tax), 2) AS total_output_tax,
       ROUND(SUM(m.itc_cgst), 2) AS itc_cgst,
       ROUND(SUM(m.itc_sgst), 2) AS itc_sgst,
       ROUND(SUM(m.itc_igst), 2) AS itc_igst,
       ROUND(SUM(m.itc_tax), 2) AS total_itc,
       ROUND(SUM((m.out_cgst - m.cn_cgst) - m.itc_cgst), 2) AS net_cgst_payable,
       ROUND(SUM((m.out_sgst - m.cn_sgst) - m.itc_sgst), 2) AS net_sgst_payable,
       ROUND(SUM((m.out_igst - m.cn_igst) - m.itc_igst), 2) AS net_igst_payable,
       ROUND(SUM((m.out_tax - m.cn_tax) - m.itc_tax), 2) AS total_net_tax_payable
  FROM (
    SELECT DATE_FORMAT(i.invoice_date, '%Y-%m') AS billing_month,
           i.subtotal AS outward_taxable, 0.00 AS cn_taxable,
           i.cgst_amount AS out_cgst, i.sgst_amount AS out_sgst, i.igst_amount AS out_igst, i.total_tax AS out_tax,
           0.00 AS cn_cgst, 0.00 AS cn_sgst, 0.00 AS cn_igst, 0.00 AS cn_tax,
           0.00 AS itc_cgst, 0.00 AS itc_sgst, 0.00 AS itc_igst, 0.00 AS itc_tax
      FROM invoices i WHERE i.status <> 'CANCELLED'
    UNION ALL
    SELECT DATE_FORMAT(cn.note_date, '%Y-%m') AS billing_month,
           0.00, cn.subtotal,
           0.00, 0.00, 0.00, 0.00,
           cn.cgst_amount, cn.sgst_amount, cn.igst_amount, cn.total_tax,
           0.00, 0.00, 0.00, 0.00
      FROM credit_notes cn INNER JOIN invoices inv ON inv.id = cn.invoice_id WHERE inv.status <> 'CANCELLED'
    UNION ALL
    SELECT DATE_FORMAT(p.purchase_date, '%Y-%m') AS billing_month,
           0.00, 0.00,
           0.00, 0.00, 0.00, 0.00,
           0.00, 0.00, 0.00, 0.00,
           p.cgst_amount, p.sgst_amount, p.igst_amount, p.total_tax
      FROM purchases p
  ) AS m
 GROUP BY m.billing_month
 ORDER BY m.billing_month DESC;
```
**Explanation:** Because MySQL/MariaDB lacks `FULL OUTER JOIN`, three `UNION ALL` legs combine sales invoices, credit notes, and inward purchase bills into a single timeline per `billing_month`. Outward taxable value and output tax first subtract credit notes, and then subtract Input Tax Credit (`ITC`) from purchases to calculate Net CGST, Net SGST, Net IGST, and Total Net GST Payable.

### 30. Customer Receivables Ageing (`DATEDIFF`, Conditional `CASE` Buckets)
**Source:** `backend/src/queries/reports.sql.js` (`GET /api/reports/receivables-ageing`)
```sql
SELECT aged.customer_id,
       aged.customer_name,
       COALESCE(aged.customer_company, 'Individual (B2C)') AS company_name,
       aged.customer_phone AS phone,
       COUNT(*) AS open_invoices,
       MAX(aged.days_overdue) AS max_days_overdue,
       ROUND(SUM(CASE WHEN aged.days_overdue <= 30 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_0_30,
       ROUND(SUM(CASE WHEN aged.days_overdue BETWEEN 31 AND 60 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_31_60,
       ROUND(SUM(CASE WHEN aged.days_overdue BETWEEN 61 AND 90 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_61_90,
       ROUND(SUM(CASE WHEN aged.days_overdue > 90 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_90_plus,
       ROUND(SUM(aged.balance_due), 2) AS total_outstanding
  FROM (
    SELECT v.customer_id,
           v.customer_name,
           v.customer_company,
           v.customer_phone,
           v.balance_due,
           GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) AS days_overdue
      FROM v_outstanding v
  ) AS aged
 GROUP BY aged.customer_id, aged.customer_name, aged.customer_company, aged.customer_phone
 ORDER BY total_outstanding DESC, aged.customer_name ASC;
```
**Explanation:** Uses `v_outstanding` (whose `balance_due` already subtracts payments and credit notes) and computes `days_overdue = GREATEST(0, DATEDIFF(as_of_date, COALESCE(due_date, invoice_date)))`, then pivots unpaid customer balances into `0-30`, `31-60`, `61-90`, and `90+` day overdue buckets.
