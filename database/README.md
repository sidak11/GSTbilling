# GST Billing & Inventory Management Database

This directory contains the MariaDB/MySQL schema, automated triggers, reporting views, seed data, and verification queries for the **GST Billing & Inventory Management System** (`gst_billing`).

---

## 1. Database Architecture

The database (`gst_billing`, `utf8mb4` / `InnoDB`) is designed around an Indian GST billing and inventory workflow matching the backend stack (`mysql2/promise`, `bcrypt`, `jsonwebtoken`, `pdfkit`) and frontend dashboard (`react`, `recharts`):

- **Access & Business Profile**: `users` stores role-based credentials (`admin`, `cashier`) with unique `username`, optional unique `email`, `phone`, `created_by`, and passwords hashed with `bcrypt`; `business_settings` stores the seller's GSTIN, address, state code (used to determine `INTRA_STATE` vs `INTER_STATE` GST), and invoice prefix for PDF generation.
- **Catalog & Inventory**: `categories` groups `products` (each carrying an HSN/SAC code, unit, purchase/selling price, GST slab rate, `stock_qty`, and `reorder_level`), while `stock_movements` maintains an immutable audit trail of every opening balance, sale, return, and quantity adjustment.
- **Billing & Payments**: `customers` supports both B2B clients (with unique `gstin`) and B2C walk-in customers (`gstin = NULL`). `invoices` records header-level GST totals (`CGST`, `SGST`, `IGST`), `invoice_items` stores line-level quantities and taxes, and `payments` tracks partial or full settlements.

---

## 2. Tables & Relationships

| Table | Primary Key | Key Relationships & Constraints |
|---|---|---|
| `users` | `id` | `UNIQUE(username)`, `UNIQUE(email)` (nullable), `FK(created_by) -> users.id`. Referenced by `invoices.created_by` and `payments.recorded_by`. |
| `business_settings` | `id` | `UNIQUE(gstin)`. Stores seller GST registration and invoice prefix. |
| `customers` | `id` | `UNIQUE(gstin)` (nullable for B2C). Referenced by `invoices.customer_id`. |
| `categories` | `id` | `UNIQUE(name)`. Referenced by `products.category_id`. |
| `products` | `id` | `UNIQUE(sku)`, `FK(category_id) -> categories.id`, `CHECK(stock_qty >= 0)`, `CHECK(gst_rate BETWEEN 0 AND 28)`. |
| `invoices` | `id` | `UNIQUE(invoice_number)`, `FK(customer_id) -> customers.id`, `FK(created_by) -> users.id`. Tracks `supply_type` (`INTRA_STATE`/`INTER_STATE`) and `status` (`UNPAID`/`PARTIAL`/`PAID`/`CANCELLED`). |
| `invoice_items` | `id` | `FK(invoice_id) -> invoices.id` (`ON DELETE CASCADE`), `FK(product_id) -> products.id` (`ON DELETE RESTRICT`), `CHECK(quantity > 0)`. |
| `payments` | `id` | `FK(invoice_id) -> invoices.id` (`ON DELETE RESTRICT`), `FK(recorded_by) -> users.id`, `CHECK(amount > 0)`. |
| `stock_movements` | `id` | `FK(product_id) -> products.id`. Audit ledger of stock deltas (`OPENING`, `PURCHASE`, `SALE`, `RETURN`, `ADJUSTMENT`). |
| `invoice_sequences` | `(prefix, fy)` | Stores atomic per-FY invoice/credit-note counters for concurrency-safe `<prefix>/<FY>/<seq>` numbering. |
| `credit_notes` | `id` | `UNIQUE(credit_note_number)`, `FK(invoice_id) -> invoices.id`, `FK(customer_id) -> customers.id`, `FK(created_by) -> users.id`. |
| `credit_note_items` | `id` | `FK(credit_note_id) -> credit_notes.id` (`ON DELETE CASCADE`), `FK(invoice_item_id) -> invoice_items.id`, `FK(product_id) -> products.id`. |
| `audit_logs` | `id` | Trigger-populated change log (`table_name`, `record_id`, `action`, `old_values` / `new_values` JSON, `changed_by` via `@app_user_id`). |
| `suppliers` | `id` | `UNIQUE(gstin)` (nullable). Vendors for inward purchases. |
| `purchases` | `id` | `UNIQUE(purchase_number)`, `FK(supplier_id) -> suppliers.id`, `FK(created_by) -> users.id`. Tracks `supply_type`, ITC GST, and `status`. |
| `purchase_items` | `id` | `FK(purchase_id) -> purchases.id` (`ON DELETE CASCADE`), `FK(product_id) -> products.id`, `CHECK(quantity > 0)`. |
| `supplier_payments` | `id` | `FK(purchase_id) -> purchases.id`, `FK(recorded_by) -> users.id`, `CHECK(amount > 0)`. |

### Entity Relationship Overview

- `categories (1) ──< (N) products`
- `products (1) ──< (N) stock_movements`
- `customers (1) ──< (N) invoices`
- `users (1) ──< (N) invoices` (`created_by`) and `users (1) ──< (N) payments` (`recorded_by`)
- `invoices (1) ──< (N) invoice_items >── (1) products`
- `invoices (1) ──< (N) payments`

---

## 3. Triggers & Views

### Automated Triggers

1. **Stock Validation & GST Calculation (`trg_invoice_items_before_insert`)**
   - Rejects `quantity <= 0` and blocks inserts into `CANCELLED` invoices.
   - Locks the target `products` row (`FOR UPDATE`) and raises `SQLSTATE '45000'` with `'Insufficient stock'` if `stock_qty < quantity`.
   - Automatically calculates `taxable_amount`, splits GST into `cgst_amount` + `sgst_amount` (`INTRA_STATE`) or `igst_amount` (`INTER_STATE`), and sets `line_total` when omitted.
2. **Stock Deduction & Invoice Total Sync (`trg_invoice_items_after_insert`)**
   - Decrements `products.stock_qty`, inserts a `SALE` row into `stock_movements`, and recalculates `invoices` header totals and `status`.
3. **Line-Item Edit & Removal (`trg_invoice_items_before_update`, `trg_invoice_items_after_update`, `trg_invoice_items_after_delete`)**
   - Validates incremental stock on quantity/product updates (raising `'Insufficient stock'` if unavailable), adjusts `products.stock_qty` and `stock_movements`, and resynchronizes invoice totals.
4. **Invoice Cancellation Stock Restore (`trg_invoices_after_update`)**
   - When an invoice's `status` transitions to `'CANCELLED'`, restores all line-item quantities back to `products.stock_qty` and logs `RETURN` entries in `stock_movements`.
5. **Payment Validation & Status Sync (`trg_payments_before_insert`, `trg_payments_after_insert`, `trg_payments_after_delete`)**
   - Prevents zero/negative payments, payments on cancelled invoices, and overpayments exceeding remaining balance.
   - Automatically recalculates `invoices.paid_amount` and updates `invoices.status` between `'UNPAID'`, `'PARTIAL'`, and `'PAID'`.

### Reporting Views

- **`v_invoice_summary`**: Joins `invoices`, `customers`, and `users` with computed `balance_due` and `item_count` for invoice listings and PDF/receipt summaries.
- **`v_gst_monthly_summary`**: Aggregates monthly `CGST`, `SGST`, `IGST`, total tax, gross revenue, collected payments, and outstanding receivables grouped by `billing_month` and `supply_type` (excluding cancelled invoices).
- **`v_low_stock_products`** (and alias **`v_low_stock`**): Lists active products whose `stock_qty <= reorder_level`, with `shortage_qty` and `stock_status` (`LOW_STOCK` or `OUT_OF_STOCK`).
- **`v_outstanding`**: Lists `UNPAID` and `PARTIAL` invoices with positive `balance_due`.
- **`v_monthly_gst`**: Aggregates monthly GST and revenue totals per billing month (excluding cancelled invoices).
- **`v_staff_summary`**: One row per `cashier` user with `total_invoices`, `total_sales`, and `last_sale_date` (excluding cancelled invoices).
- **`v_staff_sales_log`**: Line-item sales log joining `invoice_items`, `invoices`, `products`, `customers`, and `users` (including cancelled invoices).

---

## 4. Database Setup (`schema.sql` -> `seed.js` / `createAdmin.js`)

For a fresh installation, **no separate migration script is needed**—`database/schema.sql` includes all tables, columns, foreign keys, triggers, and views.

1. **Start XAMPP Services**
   - Open the **XAMPP Control Panel** and start both **Apache** and **MySQL**.
2. **Open phpMyAdmin**
   - Navigate to `http://localhost/phpmyadmin` in your browser.
3. **Import `database/schema.sql`**
   - Click the **Import** tab in the top navigation bar (no need to manually create the database first—`schema.sql` includes `CREATE DATABASE IF NOT EXISTS gst_billing` and `USE gst_billing`).
   - Click **Choose File** and select `database/schema.sql` from this project.
   - Leave Format as **SQL**, scroll down, and click **Go** (or **Import**).
4. **Verify the Import**
   - Select **`gst_billing`** in the left sidebar and confirm all **17 tables** and **9 views** (`v_invoice_summary`, `v_gst_monthly_summary`, `v_low_stock_products`, `v_low_stock`, `v_outstanding`, `v_monthly_gst`, `v_staff_summary`, `v_staff_sales_log`, `v_input_tax_credit`) appear.
5. **Seed Real Password Hashes & Sample Data**
   - From `backend/`, run the full sample seeder (recommended for demo/dev):
     ```bash
     node src/scripts/seed.js
     ```
   - Or run only the admin bootstrap script to replace the placeholder admin hash:
     ```bash
     node src/scripts/createAdmin.js
     ```
6. **Run Verification Queries (Optional)**
   - With `gst_billing` selected, open the **SQL** or **Import** tab and run `database/test_queries.sql` to verify triggers, views, CRUD queries, joins, aggregations, and subqueries.
   - To test the `'Insufficient stock'` guard, uncomment and run the negative test `INSERT` inside Section `2D` of `database/test_queries.sql`—phpMyAdmin will display `#1644 - Insufficient stock`.

> **CLI Alternative** *(run from the project root using the `mysql` binary in your PATH or XAMPP `mysql/bin` folder)*:
> ```bash
> mysql -u root < database/schema.sql
> mysql -u root gst_billing < database/test_queries.sql
> ```
>
> **Existing Databases Only:** `database/migration_staff.sql` is an idempotent upgrade script only for databases imported prior to staff management support. Do not run it as a required step on fresh installs.

---

## 5. Configuring `backend/.env`

Ensure `backend/.env` matches your XAMPP MySQL settings (`backend/src/config/db.js` reads these environment variables):

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=gst_billing
JWT_SECRET=replace_with_a_long_random_secret_key
PORT=5000
```

- For default XAMPP installations, `DB_USER` is `root` and `DB_PASSWORD` is empty (`""`).
- Keep `DB_NAME=gst_billing` so the connection pool targets the imported database.
- Verify the backend connection by starting the server (`npm run backend`) and checking `GET http://localhost:5000/api/health`, which should return `{"status":"ok","database":"connected"}`.
