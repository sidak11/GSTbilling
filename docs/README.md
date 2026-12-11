# GST Billing & Inventory Management System — Documentation

A full-stack **GST Billing & Inventory Management System** built with **React (Vite)**, **Node.js / Express**, **MySQL / MariaDB (XAMPP)**, **PDFKit**, and **Recharts**.

---

## Documentation Index

- **[ER Diagram (Mermaid)](./ER_DIAGRAM.md)** — Entity-Relationship diagram of all 9 tables and relationships
- **[Database Normalization](./NORMALIZATION.md)** — 1NF, 2NF, and 3NF breakdown of the `gst_billing` schema
- **[15 Project SQL Queries](./SQL_QUERIES.md)** — Joins, `GROUP BY` aggregations, subqueries, and views used in the backend
- **[Viva Q&A Sheet (20 Questions)](./VIVA_QA.md)** — Common project viva questions with concise answers

---

## 1. Prerequisites

- **XAMPP** (Apache + MySQL/MariaDB)
- **Node.js** (v18+ recommended) and `npm`

---

## 2. Database Setup (XAMPP + phpMyAdmin)

1. Open the **XAMPP Control Panel** and start **Apache** and **MySQL**.
2. Open `http://localhost/phpmyadmin` in your browser.
3. Click the **Import** tab, select `database/schema.sql` from the project root, and click **Go**.
   - This creates the `gst_billing` database, all **17 tables**, **triggers**, **9 views** (including staff views and `v_input_tax_credit`), and baseline seed data. No separate migration step is needed for fresh installs.
   - *(Note: `POST /api/inventory/purchase` is retained as a legacy compatibility endpoint and now routes through `purchases` and `purchase_items`.)*
4. *(Optional CLI import from the project root using your XAMPP/MySQL `mysql` client):*
   ```bash
   mysql -u root < database/schema.sql
   ```

---

## 3. Backend Setup

1. Install backend dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Configure `backend/.env`:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=
   DB_NAME=gst_billing
   JWT_SECRET=change_this_to_a_strong_secret_key
   PORT=5001
   ```
   > **macOS Note:** macOS Control Center (AirPlay Receiver) listens on port `5000` by default. Using `PORT=5001` avoids port conflicts with AirPlay Receiver.
3. Populate realistic sample data (2 users, 8 customers, 10 products, 15 invoices, 20 payments) with real `bcrypt` password hashes:
   ```bash
   node src/scripts/seed.js
   ```
   *(Or run `node src/scripts/createAdmin.js` to replace only the placeholder admin hash after importing `schema.sql`.)*
4. Start the backend API server:
   ```bash
   npm run dev
   ```
   Verify health at `http://localhost:5001/api/health`.

---

## 4. Frontend Setup

1. Install frontend dependencies:
   ```bash
   cd frontend
   npm install
   ```
2. Configure `frontend/.env` to match your backend port:
   ```env
   VITE_API_URL=http://localhost:5001/api
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
4. Open http://localhost:5173/ in your browser.

---

## 5. Run Both Servers Together (Root)

From the project root directory:

```bash
npm run dev
```

---

## 6. Default Login Credentials

After running `node backend/src/scripts/seed.js` (or `createAdmin.js`):

| Role | Username | Email | Password | Permissions |
|---|---|---|---|---|
| `admin` | `admin` | `admin@gstbilling.in` | `Admin@123` | Full access (including Delete & Reports/Dashboard analytics) |
| `cashier` (Staff) | `priya` | `priya@gstbilling.in` | `Staff@123` | Customers, Categories, Products (create/edit), Inventory, Invoices, Payments |

---

## 7. Project Structure

```text
GST/
├── backend/
│   ├── .env
│   └── src/
│       ├── config/db.js              # MySQL2 connection pool
│       ├── controllers/              # Route business logic
│       ├── middleware/               # verifyToken, requireRole, notFound, errorHandler
│       ├── queries/reports.sql.js    # Standalone viva-ready report SQL queries
│       ├── routes/                   # Express route definitions
│       ├── scripts/                  # createAdmin.js & seed.js
│       ├── utils/                    # apiResponse, validators, numberToWords, invoicePdfGenerator
│       └── server.js
├── database/
│   ├── schema.sql                    # Tables, constraints, triggers, views, baseline seed
│   ├── migration_staff.sql           # Optional idempotent upgrade for pre-staff databases
│   ├── test_queries.sql              # Verification queries with expected outputs
│   └── README.md
├── docs/                             # Project documentation & viva prep
├── frontend/
│   ├── .env
│   └── src/
│       ├── api/axios.js              # Axios instance with JWT interceptor
│       ├── components/               # Layout, ProtectedRoute, ConfirmDeleteModal
│       ├── context/                  # AuthContext & useAuth hook
│       ├── pages/                    # Dashboard, Login, Customers, Categories, Products, Inventory, Invoices, Payments, Reports
│       └── utils/                    # Client validators & CSV exporter
└── package.json
```
