# Project Viva Q&A Sheet (20 Questions)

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

### 7. How are sequential invoice numbers like `INV-2026-0001` generated safely?
Inside the `POST /api/invoices` transaction, the backend locks matching invoice numbers for the year using `SELECT invoice_number ... WHERE invoice_number LIKE 'INV-2026-%' ORDER BY invoice_number DESC LIMIT 1 FOR UPDATE`, increments the numeric suffix, and pads it to 4 digits.

### 8. How does payment recording update invoice status?
`POST /api/payments` checks `v_outstanding` to ensure the payment does not exceed `balance_due`, then inserts only into `payments`. The `trg_payments_after_insert` trigger recalculates `SUM(amount)` and automatically sets `invoices.status` to `'PARTIAL'` or `'PAID'` (or `'UNPAID'` if payments are deleted).

### 9. What is the difference between a SQL View and a Table, and which views did you create?
A view is a saved virtual query computed dynamically from underlying tables without duplicating stored data. This project uses `v_invoice_summary`, `v_gst_monthly_summary`, `v_monthly_gst`, `v_low_stock_products` / `v_low_stock`, and `v_outstanding`.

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
