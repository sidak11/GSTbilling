# Project Viva Q&A Sheet (36 Questions)

### 1. What is the architecture of this GST Billing & Inventory Management System?
It uses a three-tier architecture: a **React (Vite)** single-page frontend communicating over REST JSON APIs (`Axios`) with a **Node.js + Express** backend, backed by a **MySQL / MariaDB** relational database (`gst_billing`) running on XAMPP.

### 2. How does the system decide between CGST + SGST and IGST?
In `POST /api/invoices`, the backend loads `business_settings.state_code` (seller's state, e.g., `27` for Maharashtra) and compares it with `customers.state_code`. If they match, supply is `INTRA_STATE` and GST splits equally into `CGST` (`rate / 2`) and `SGST` (`rate / 2`). If they differ, supply is `INTER_STATE` and full GST applies as `IGST`.

### 3. Why should prices and GST rates never be trusted from the frontend during invoice creation?
A malicious or stale client could tamper with request payloads. In `POST /api/invoices`, the backend accepts only `product_id` and `quantity`, and fetches the authoritative `selling_price` and `gst_rate` directly from the `products` table inside the database transaction.

### 4. How is stock managed without race conditions when creating an invoice?
Inside `trg_invoice_items_before_insert`, MySQL locks the target `products` row using `SELECT stock_qty ... FOR UPDATE`. If `stock_qty < NEW.quantity`, the trigger raises `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Insufficient stock'`, forcing the Express transaction to `ROLLBACK` and return HTTP `400`.

### 5. Why do you update `stock_qty` via database triggers instead of Node.js code?
Using `BEFORE`/`AFTER` triggers on `invoice_items` guarantees that stock validation, stock deduction, and `stock_movements` audit logging happen atomically regardless of whether rows are inserted via the API, phpMyAdmin, or test scripts—and prevents double deduction.

### 6. How does invoice cancellation restore stock?
`PATCH /api/invoices/:id/cancel` sets `invoices.status = 'CANCELLED'` inside a transaction. The `trg_invoices_after_update` trigger detects `OLD.status <> 'CANCELLED' AND NEW.status = 'CANCELLED'`, restores all item quantities to `products.stock_qty`, and inserts `'RETURN'` entries into `stock_movements`.

### 7. How are sequential invoice numbers like `INV/2026-27/0001` generated safely?
Inside the `POST /api/invoices` transaction, the backend computes the Indian Financial Year (`April–March`, e.g., `2026-27`) from `invoice_date` and atomically increments `invoice_sequences` using `INSERT INTO invoice_sequences (prefix, fy, last_no) VALUES (?, ?, LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`, padding the returned sequence to 4 digits (`INV/2026-27/0001`).

### 8. How does payment recording update invoice status?
`POST /api/payments` checks `v_outstanding` to ensure the payment does not exceed `balance_due`, then inserts only into `payments`. The `trg_payments_after_insert` trigger recalculates `SUM(amount)` and automatically sets `invoices.status` to `'PARTIAL'` or `'PAID'` (or `'UNPAID'` if payments are deleted).

### 9. What is the difference between a SQL View and a Table, and which views did you create?
A view is a saved virtual query computed dynamically from underlying tables without duplicating stored data. This project uses 9 views: `v_invoice_summary`, `v_gst_monthly_summary`, `v_monthly_gst`, `v_low_stock_products`, `v_low_stock`, `v_outstanding`, `v_staff_summary`, `v_staff_sales_log`, and `v_input_tax_credit`.

### 10. Why does `invoice_items` store `unit_price` and `gst_rate` if they already exist in `products`?
It is intentional snapshot denormalization for GST compliance: if a product's price or GST slab changes in the future, previously issued tax invoices must remain legally immutable.

### 11. Why is `customers.gstin` defined as `UNIQUE` yet `NULL`able?
B2B customers have a unique 15-character GSTIN, whereas B2C walk-in customers do not have a GSTIN. In MySQL/MariaDB, a `UNIQUE` index allows multiple `NULL` values while still preventing duplicate non-null GSTINs.

### 12. How do you prevent deleting customers or products that appear in invoices?
Both at the database level (`FOREIGN KEY ... ON DELETE RESTRICT` on `invoices.customer_id` and `invoice_items.product_id`) and in the backend controllers (explicit reference count check returning HTTP `409 Conflict` with a user-friendly message).

### 13. How is authentication implemented?
`POST /api/auth/login` verifies the user's `username` (or `email`) and compares the plaintext password against `users.password_hash` using `bcrypt.compare`. On success, it signs a JWT containing `{ user_id, username, role }` with `JWT_SECRET`, and the React frontend stores it in `localStorage` and attaches it via an Axios request interceptor.

### 14. How is Role-Based Access Control (RBAC) enforced?
Middleware `verifyToken` validates the JWT on protected routes, and `requireRole('admin')` restricts all `DELETE` routes (`/customers`, `/categories`, `/products`) and all `/api/reports/*` routes to `admin` users (returning `403 Forbidden` for `staff`). On the frontend, `ProtectedRoute` and `Layout` also guard admin-only routes and buttons.

### 15. How do you prevent SQL injection?
Every database query uses parameterized `?` placeholders via `mysql2/promise` (`pool.query(sql, params)`), so user inputs are never interpolated directly into SQL strings.

### 16. How does PDF invoice download handle JWT authentication?
A plain `<a href="/api/invoices/:id/pdf">` link cannot send custom `Authorization` headers. Instead, `InvoiceDetailPage` uses the Axios client (`api.get(..., { responseType: 'blob' })`) so the interceptor attaches `Bearer <token>`, then creates a temporary `Blob` object URL to trigger the file download.

### 17. How do you convert the invoice grand total into Indian Rupees in words?
`backend/src/utils/numberToWords.js` splits the amount into rupees and paise and formats the integer part using the Indian numbering system (`Crore`, `Lakh`, `Thousand`, `Hundred`), e.g., `Rupees Thirty Six Thousand Five Hundred Eighty Only`.

### 18. Why does the project use a separate `stock_movements` table?
Updating `stock_qty` directly on `products` only shows the current quantity, not *why* it changed. `stock_movements` records every delta (`OPENING`, `PURCHASE`, `SALE`, `RETURN`, `ADJUSTMENT`) with timestamps and reference IDs for full inventory auditing.

### 19. How does CSV export work on the Reports page, and how do you handle special characters?
`frontend/src/utils/csvExport.js` builds CSV rows client-side from the filtered report data, wraps cells containing commas, quotes, or newlines in escaped double quotes, and neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`) on string values before triggering a `text/csv` blob download.

### 20. What happens if an API request fails anywhere in Express?
Errors are forwarded via `next(err)` (or Express 5 async rejection handling) to the global `errorHandler` middleware (`backend/src/middleware/errorMiddleware.js`), which maps `AppError`, JWT errors, duplicate key errors (`409`), and MySQL `SIGNAL` trigger errors (`400`) into a consistent `{ success: false, data: null, message }` JSON response.

---

## Advanced Architecture, Concurrency, GST & Audit Questions

### 21. Why enforce stock, invoice totals, and payment checks in MySQL triggers instead of only in Node.js?
Application logic only protects requests going through Express, whereas database triggers enforce invariants at the storage boundary regardless of the client. Placing `SIGNAL SQLSTATE '45000'` guards and total/stock recalculations in `BEFORE`/`AFTER` triggers makes overselling, over-returning, or overpaying structurally impossible.

### 22. How do database transactions protect multi-step operations like invoice creation or credit notes?
Every multi-table write (`POST /api/invoices`, `POST /api/credit-notes`, `POST /api/payments`, `POST /api/purchases`, `PATCH /api/invoices/:id/cancel`) executes inside `BEGIN` / `COMMIT` with `ROLLBACK` on any failure. If the last line item fails a stock check, all earlier stock deductions, sequence updates, and invoice headers roll back atomically.

### 23. What isolation level does InnoDB use by default, and why is explicit row locking still needed?
MySQL/MariaDB InnoDB defaults to `REPEATABLE READ`, where plain `SELECT` queries use non-locking MVCC snapshots. Without `SELECT ... FOR UPDATE`, two concurrent cashiers reading the same `stock_qty` or `balance_due` would see stale snapshots and oversell or overpay; `FOR UPDATE` acquires exclusive row locks on the latest committed row.

### 24. How does the system prevent deadlocks during concurrent invoice creation?
Deadlocks occur when Transaction A locks product 1 then product 2 while Transaction B locks product 2 then product 1. `createInvoice` first merges duplicate `product_id`s and sorts line items in ascending `product_id` order so every transaction acquires row locks in the same canonical order, and retries the transaction once on `ER_LOCK_DEADLOCK`.

### 25. Why use credit notes instead of cancelling paid invoices under GST?
Under Indian GST rules, an invoice on which payment or tax reporting has already occurred cannot simply be erased. `cancelInvoice` is restricted to `admin` and blocked (`400`) whenever `paid_amount > 0` or credit notes already exist; refunds/returns on paid invoices are issued as GST Credit Notes (`CN/<FY>/<seq>`), which restore stock, log `'RETURN'` in `stock_movements`, and reduce `balance_due` and monthly net GST liability.

### 26. Why generate invoice, credit note, and purchase numbers using `invoice_sequences` instead of `SELECT MAX(id)` or `LIKE`?
`SELECT ... FOR UPDATE` scanning a prefix in `invoices` causes range locks and fails when a new financial year starts or no matching row exists yet. `INSERT INTO invoice_sequences (prefix, fy, last_no) VALUES (?, ?, LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)` atomically allocates a unique, gap-minimal, concurrency-safe sequence per `(prefix, fy)` (April–March) within the 16-character GST invoice number rule.

### 27. Explain the GST Section 15 discount-before-tax rule and how rounding remainder is handled.
Under GST Section 15, trade discounts given at the time of supply reduce the taxable value before tax is computed. `createInvoice` validates `0 <= discount <= sum(line gross)`, allocates the discount proportionally across line items (rounded to 2 decimals), assigns any rounding remainder to the final line so `SUM(line_discount) === invoice.discount_amount`, and computes CGST/SGST or IGST on `taxable_amount = gross - line_discount`. The DB triggers sum line totals directly without subtracting header discount a second time.

### 28. How do vendor purchases, `purchase_price`, and Input Tax Credit (ITC) work?
Recording a purchase bill (`PUR/<FY>/<seq>`) inserts into `purchases` and `purchase_items`. `trg_purchase_items_after_insert` adds purchased units to `products.stock_qty`, updates `products.purchase_price` to the latest unit cost, logs a `'PURCHASE'` movement in `stock_movements`, and recomputes purchase totals; `v_input_tax_credit` aggregates monthly `itc_cgst`, `itc_sgst`, and `itc_igst` from `purchases`.

### 29. How does GSTR-3B compute Net GST Payable?
`GET /api/reports/gstr3b-summary` merges three `UNION ALL` legs (`invoices` minus `credit_notes` minus `purchases`) per `billing_month`. Net Output Tax equals gross non-cancelled invoice tax minus credit-note tax in the issue month, and Net Tax Payable per head (`CGST`, `SGST`, `IGST`) equals `Output Tax − Input Tax Credit (ITC)`.

### 30. How do audit triggers know which user performed a database change without modifying every controller query?
Write transactions call `pool.withUser(conn, req.user.user_id)`, executing `SET @app_user_id = ?` on the active connection before committing and resetting it to `NULL` in `finally`. `AFTER INSERT/UPDATE/DELETE` triggers read `@app_user_id` into `audit_logs.changed_by` alongside `JSON_OBJECT(...)` `old_values` and `new_values` (strictly omitting `users.password_hash`).

### 31. How does the system validate Indian GSTINs beyond a simple length check?
`validators.js` validates: (1) the 15-character regex pattern, (2) the official **Mod-36 checksum** check character at position 15 (`isValidGstinChecksum`), and (3) `validateGstinStateMatch` requiring the first 2 digits of the GSTIN to match the party's 2-digit `state_code` so intra-state vs inter-state GST can never be misclassified.

### 32. Why block `DELETE /api/products/:id` with HTTP 409 when a product has history instead of cascading?
Deleting a product referenced by invoices, credit notes, or stock movements would destroy historical GST tax reports and stock ledger continuity. `deleteProduct` returns `409 Conflict` when transactions exist (suggesting soft deactivation via `is_active = 0`), allowing hard delete only when `stock_movements` has nothing beyond `OPENING`.

### 33. How are pagination and dynamic sorting implemented safely without SQL injection risk?
`backend/src/utils/pagination.js` clamps `page` (`>= 1`) and `limit` (`1..100`), binds `LIMIT ? OFFSET ?` as integers, and maps `?sort_by=` strictly through a per-controller column whitelist (`ALLOWED_SORT_COLUMNS`) rather than interpolating user-supplied column names into `ORDER BY`.

### 34. What happens if an admin deactivates a staff member while their JWT is still valid?
`verifyToken` revalidates the user ID against the database (`SELECT id, role, is_active FROM users`) via a 30-second in-memory TTL cache, and `staffController` clears that user's cache entry whenever status or password changes—so their very next request immediately fails with `401 'Account deactivated'`.

### 35. How does invoice PDF generation create UPI payment QR codes?
For `UNPAID` or `PARTIAL` invoices with `balance_due > 0` when `business_settings.upi_id` is configured, `invoicePdfGenerator.js` formats an NPCI `upi://pay?pa=<VPA>&pn=<business>&am=<balance_due>&cu=INR&tn=<invoice_number>` deep link, renders it as a PNG buffer using `qrcode`, and embeds it beside the totals alongside bank details and terms & conditions.

### 36. How do Docker Compose and backups handle fresh database initialization and disaster recovery?
In `docker-compose.yml`, MySQL mounts `database/schema.sql` into `/docker-entrypoint-initdb.d/01-schema.sql` to initialize tables, triggers, and views on first boot, and the backend entrypoint runs `seed.js` once if the placeholder admin hash is detected. `scripts/backup.sh` runs `mysqldump --single-transaction --routines --triggers` into dated `.sql` backups that can be restored directly via `mysql < backup.sql`.
