# GST Billing & Inventory Management System

A full-stack **GST Billing, Inventory & Compliance Management System** built with **React (Vite)**, **Node.js / Express 5**, and **MySQL / MariaDB**. Designed for Indian GST workflows with database-enforced stock and tax integrity via InnoDB transactions, row locking (`FOR UPDATE`), triggers, and reporting views.

---

## Features

- **Role-Based Authentication & Security**
  - `bcrypt` password hashing, signed JWTs, DB active-user revalidation cache (30s TTL cleared on deactivation/password change), in-app password updates, `helmet`, strict `CORS_ORIGIN`, `100kb` JSON payload limit, and login/API rate limiting.
  - Admin vs. Staff (`cashier`) permissions enforced in both Express middleware and React routes.
- **Customer, Supplier & Product Master Data**
  - Customer & Supplier CRUD with Indian 15-character **GSTIN regex + Mod-36 checksum validation** and automatic `state_code` prefix verification.
  - Products tagged with **HSN/SAC codes**, UQC units, valid GST slabs (`0%`, `5%`, `12%`, `18%`, `28%`), reorder-level alerts, soft deactivation (`is_active`), and an immutable `stock_movements` audit ledger (`OPENING`, `PURCHASE`, `SALE`, `RETURN`, `ADJUSTMENT`).
- **GST-Compliant Invoicing (Section 15)**
  - Automatic **Intra-State (`CGST + SGST`)** vs. **Inter-State (`IGST`)** calculation from `business_settings.state_code` vs. `customers.state_code`.
  - Pre-tax invoice discount allocated proportionally across line items before GST is computed; rounding remainders are adjusted on the final line.
  - Concurrency-safe Indian Financial Year sequential numbering (`INV/2026-27/0001`, April–March) backed by `invoice_sequences`, duplicate `product_id` merging, ascending lock ordering, and automatic deadlock retry.
- **Payments, Credit Notes & Cancellations**
  - Installment payments (`UNPAID` → `PARTIAL` → `PAID`) enforced by `SELECT ... FOR UPDATE` and database triggers rejecting overpayments.
  - **GST Credit Notes (`CN/<FY>/<seq>`)** for sales returns on paid/partial invoices, restoring stock and reducing `balance_due` and monthly GST tax liability.
  - Invoice cancellation restricted to `admin` and blocked once payments or credit notes exist.
- **Purchases & Input Tax Credit (ITC)**
  - Purchase bills (`PUR/<FY>/<seq>`), supplier payments, automatic stock + latest `purchase_price` updates via triggers, and monthly ITC aggregation (`v_input_tax_credit`).
- **GSTR Compliance & Financial Reports (Admin)**
  - **GSTR-3B Summary** (with highlighted **Net GST Payable** card: Output Tax minus Credit Notes minus Purchase ITC per CGST/SGST/IGST), **GSTR-1 B2B**, **GSTR-1 B2C**, **HSN Summary**, **Credit Notes Register**, **Receivables Ageing (`0-30`, `31-60`, `61-90`, `90+`)**, and Sales Overviews.
  - Month picker (`?month=YYYY-MM`) and date-range filters, table totals rows, and server-generated **UTF-8 BOM CSV downloads** with spreadsheet formula-injection protection.
- **PDF Generation, UPI QR Codes & Sharing**
  - A4 tax invoice & credit note PDFs (`PDFKit`) with Indian Rupees in words, seller bank details, terms & conditions, optional logo, and dynamic **UPI payment QR codes (`qrcode`)** on `UNPAID`/`PARTIAL` invoices.
  - **Share on WhatsApp** (`wa.me` prefilled message), conditional **Email Invoice** (`nodemailer` SMTP attachment — hidden automatically when SMTP env vars are not set), and print-friendly A4 `@media print` styling.
- **Audit Logging & Automated Testing**
  - Trigger-driven row-level `audit_logs` capturing `old_values`/`new_values` JSON diffs and `changed_by` (`@app_user_id`), excluding password hashes.
  - **36 Jest + Supertest tests** running against an isolated `gst_billing_test` database and GitHub Actions MySQL CI.

---

## Screenshots

> Replace the placeholder paths below with captured screenshots in `docs/screenshots/`:

| Dashboard Analytics | New GST Invoice |
|---|---|
| ![Dashboard Placeholder](docs/screenshots/dashboard.png) | ![New Invoice Placeholder](docs/screenshots/new-invoice.png) |

| Invoice Detail & Print / Share | GSTR-3B & Compliance Reports |
|---|---|
| ![Invoice Detail Placeholder](docs/screenshots/invoice-detail.png) | ![Reports Placeholder](docs/screenshots/reports-gstr3b.png) |

---

## Quick Start

### Option A: Docker Compose (Recommended for Clean Machines)

Prerequisites: **Docker** and **Docker Compose** (`v2+`).

```bash
# 1. Start MySQL 8.0, Express backend, and Nginx-served React frontend
docker compose up -d --build

# 2. Check container logs (MySQL imports database/schema.sql automatically and backend seeds sample data on first boot)
docker compose logs -f backend
```

Open **http://localhost** in your browser.
- Frontend UI: `http://localhost` (port `80`, Nginx proxies `/api/*` to the backend)
- Backend API & Healthcheck: `http://localhost:5001/api/health`
- MySQL: `localhost:3306` (`gst_billing` database persisted in `mysql_data` volume)

To stop containers cleanly:
```bash
docker compose down          # keeps mysql_data volume
docker compose down -v       # removes volume for a fresh reset
```

### Option B: Manual Setup (XAMPP / Local MySQL + Node.js)

Prerequisites: **Node.js 18+**, **MySQL 8.x** or **MariaDB 10.x** (e.g. XAMPP).

1. **Import Database Schema**
   ```bash
   mysql -u root < database/schema.sql
   ```
   *(Or import `database/schema.sql` via phpMyAdmin. No extra migration step is needed for fresh installs.)*

2. **Configure & Seed Backend**
   ```bash
   cd backend
   cp .env.example .env      # Set DB_* and a 32+ char JWT_SECRET
   npm install
   node src/scripts/seed.js  # Creates real bcrypt hashes + realistic sample invoices/purchases
   npm run dev
   ```

3. **Configure & Start Frontend**
   ```bash
   cd frontend
   cp .env.example .env      # Default VITE_API_URL=http://localhost:5001/api
   npm install
   npm run dev
   ```

4. **Or run both servers together from the project root:**
   ```bash
   npm run dev
   ```
   Open **http://localhost:5173** in your browser.

5. **Run Automated Backend Tests:**
   ```bash
   cd backend
   npm test
   ```
   Uses an isolated `gst_billing_test` database (`DB_NAME_TEST`) and refuses to run if pointed at `gst_billing`.

---

## Default Login Credentials

| Role | Username | Email | Password | Access Scope |
|---|---|---|---|---|
| `admin` | `admin` | `admin@gstbilling.in` | `Admin@123` | Full access (Reports, Staff, Business Settings, Audit Logs, Purchases, Deletes, Invoice Cancel) |
| `cashier` (Staff) | `priya` | `priya@gstbilling.in` | `Staff@123` | Dashboard KPIs/Billing workflow: Customers, Suppliers, Categories, Products (create/edit), Inventory, Invoices, Payments, Credit Notes, Purchases |

> Change default passwords immediately via **Change Password** in the UI before deploying beyond local/demo environments.

---

## API Overview

All protected routes require `Authorization: Bearer <token>` and return `{ success, data, message }` (except PDF binary streams and `?format=csv` downloads).

| Module | Method & Endpoint | Access | Description |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | API & database connectivity check (`SELECT 1`) |
| **Auth** | `POST /api/auth/login` | Public (10/15m limit) | Authenticate by username/email, password & role |
| | `GET /api/auth/me` | Authenticated | Return active authenticated user profile |
| | `PATCH /api/auth/change-password` | Authenticated | Change current user password (min 8 chars) |
| **Business** | `GET /api/business-settings` | Authenticated | Fetch seller details, GSTIN, UPI ID, bank details, terms |
| | `PUT /api/business-settings` | Admin | Update seller details, GSTIN, prefix, UPI ID, logo, bank/terms |
| **Customers** | `GET / POST / PUT / DELETE /api/customers` | Auth (`DELETE`: Admin) | Customer CRUD with GSTIN checksum & state-code check |
| **Suppliers** | `GET / POST / PUT / DELETE /api/suppliers` | Auth (`DELETE`: Admin) | Supplier CRUD with GSTIN checksum & state-code check |
| **Catalog** | `GET / POST / PUT / DELETE /api/categories` | Auth (`DELETE`: Admin) | Product category management |
| | `GET / POST / PUT / DELETE /api/products` | Auth (`DELETE`: Admin) | Product catalog, HSN/GST slabs, soft-deactivate (`409` if used) |
| **Inventory** | `GET /api/inventory/movements` & `/low-stock` | Authenticated | Stock ledger history & reorder alerts |
| | `POST /api/inventory/adjust` | Authenticated | Stock adjustment (`ADJUSTMENT` movement) |
| | `POST /api/inventory/purchase` | Authenticated | Legacy stock restock endpoint routed via `purchases` |
| **Invoices** | `GET / POST /api/invoices` | Authenticated | Paginated invoice list & GST invoice creation |
| | `GET /api/invoices/:id` & `/:id/pdf` | Authenticated | Invoice detail (`smtp_configured` flag) & PDF with UPI QR |
| | `POST /api/invoices/:id/email` | Authenticated | Email PDF invoice via Nodemailer SMTP (`503` if unconfigured) |
| | `PATCH /api/invoices/:id/cancel` | Admin | Cancel unpaid invoice & restore stock (`400` if paid) |
| **Payments** | `GET / POST /api/payments` | Authenticated | Paginated payment receipts & installment recording |
| **Credit Notes** | `GET / POST /api/credit-notes` & `/:id/pdf` | Authenticated | Sales returns, stock restore, balance adjustment & PDF |
| **Purchases** | `GET / POST /api/purchases`, `POST /:id/payments` | Authenticated | Vendor purchase bills (`PUR/<FY>/<seq>`) & supplier payouts |
| **Reports** | `GET /api/reports/dashboard` | Admin | KPI summary & monthly sales / top product charts |
| | `GET /api/reports/gstr3b-summary` | Admin | Net outward tax − credit notes − ITC payable (`?month=` / `?format=csv`) |
| | `GET /api/reports/gstr1-b2b` & `/gstr1-b2c` | Admin | B2B rate-wise & B2C state/rate outward registers (`?format=csv`) |
| | `GET /api/reports/hsn-summary` & `/credit-notes` | Admin | HSN UQC summary & Credit Notes register (`?format=csv`) |
| | `GET /api/reports/receivables-ageing` | Admin | Overdue balances in `0-30`, `31-60`, `61-90`, `90+` day buckets |
| | `GET /api/reports/gst-summary`, `/itc-summary`, `/customer-sales`, `/product-sales` | Admin | Monthly GST, ITC, customer, and product analytics (`?format=csv`) |
| **Staff** | `GET / POST / PUT / PATCH /api/staff` | Admin | Cashier account management, status toggle, password reset, sales logs |
| **Audit Logs** | `GET /api/audit-logs` | Admin | Filterable old/new JSON audit trail across core tables |

---

## Database Backup & Restore

Use [scripts/backup.sh](scripts/backup.sh) to generate timestamped SQL dumps containing all tables, data, triggers, views, and sequences:

```bash
# Local MySQL / XAMPP
chmod +x scripts/backup.sh
DB_USER=root DB_PASSWORD="" ./scripts/backup.sh

# Docker Compose MySQL container
DOCKER_SERVICE=mysql DB_PASSWORD=gst_root_password ./scripts/backup.sh
```

Backups are written to `./backups/gst_billing_YYYY-MM-DD_HH-MM-SS.sql`.

### Restore Steps

1. Create the target database if restoring to a fresh server:
   ```bash
   mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS gst_billing CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   ```
2. Import the backup file:
   ```bash
   # Local MySQL / XAMPP
   mysql -u root -p gst_billing < backups/gst_billing_2026-12-11_17-05-00.sql

   # Docker Compose
   docker compose exec -T mysql mysql -u root -pgst_root_password gst_billing < backups/gst_billing_2026-12-11_17-05-00.sql
   ```

---

## Known Limitations

- **Single Tenant / Single Branch Profile:** Designed for one legal business entity (`business_settings` row 1); multi-branch GSTIN switching per store is not supported.
- **Email Delivery Requires External SMTP:** `POST /api/invoices/:id/email` and the **Email Invoice** button depend on `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` environment variables; when absent, the email button is hidden cleanly in the UI.
- **WhatsApp Sharing Uses Client Deep Links:** Clicking **Share on WhatsApp** opens `https://wa.me/...` in the user's browser/WhatsApp app rather than sending automated WhatsApp Business Cloud API messages with server-attached PDFs.
- **GST Portal Direct Filing / e-Invoice Not Included:** GSTR-1, GSTR-3B, and HSN reports export Excel-friendly UTF-8 CSVs for review/offline tools rather than integrating live GSTN GSP APIs, IRN generation, or e-Way Bill APIs.
- **Sequential Backups Require Cron / Scheduler:** `scripts/backup.sh` runs on demand; automated nightly backups should be scheduled via `cron` or Task Scheduler.

---

## Further Documentation

- [ER Diagram (Mermaid)](docs/ER_DIAGRAM.md)
- [Database Normalization (1NF–3NF + Denormalization)](docs/NORMALIZATION.md)
- [30 Production SQL Queries](docs/SQL_QUERIES.md)
- [Viva Q&A Sheet (36 Questions)](docs/VIVA_QA.md)
- [Detailed Setup Guide](docs/README.md)
