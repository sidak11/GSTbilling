# 15 SQL Queries Used in the Project

Below are 15 production SQL queries used across the backend controllers, `backend/src/queries/reports.sql.js`, and database views (`database/schema.sql`), categorized by **JOINs**, **GROUP BY & Aggregates**, **Subqueries**, and **Views**.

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
