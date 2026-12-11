# Database Normalization Explanation (1NF, 2NF, 3NF)

The `gst_billing` schema is normalized up to **Third Normal Form (3NF)** across all 17 tables to eliminate redundant storage, update anomalies, and insertion/deletion anomalies, while preserving intentional audit and GST-compliance snapshots where legally required.

---

## 1. First Normal Form (1NF)

**Rule:** Every column must hold **atomic (indivisible) values**, there must be **no repeating groups or comma-separated lists**, and each table must have a **primary key**.

### How `gst_billing` satisfies 1NF
- Every entity table defines an explicit `AUTO_INCREMENT` surrogate primary key (`id`), while `invoice_sequences` defines the composite primary key `(prefix, fy)`.
- Invoice line items (`invoice_items`), credit note return lines (`credit_note_items`), and vendor purchase lines (`purchase_items`) are stored as separate atomic rows rather than comma-separated arrays inside header tables.
- Customer installment receipts (`payments`), supplier payouts (`supplier_payments`), and post-supply adjustments (`credit_notes`) are each normalized into individual child rows instead of repeating `payment_1`, `payment_2`, or `return_qty` columns.
- Customer/supplier address attributes (`address`, `city`, `state`, `state_code`, `pincode`) and user identifiers (`username`, `full_name`, `email`, `phone`) are stored as atomic columns.

---

## 2. Second Normal Form (2NF)

**Rule:** The table must be in **1NF**, and **every non-key attribute must be fully functionally dependent on the entire primary key** (no partial dependencies on a subset of a composite key).

### How `gst_billing` satisfies 2NF
- **Child line tables (`invoice_items`, `credit_note_items`, `purchase_items`):** Use a surrogate primary key `id` and store only attributes specific to that transaction line (`quantity`, `unit_price`/`unit_cost`, `discount_amount`, `taxable_amount`, tax split, `line_total`). Parent header fields (`invoice_date`, `customer_id`) stay in `invoices`, and catalog fields (`name`, `hsn_code`, `unit`) stay in `products`.
- **Counter table `invoice_sequences(prefix, fy, last_no)`:** Its only non-key column `last_no` depends on the **entire** composite primary key `(prefix, fy)`—different prefixes (`INV`, `CN`, `PUR`) and different financial years (`2026-27`, `2027-28`) each maintain an independent counter with zero partial dependency.
- **Ledger table `stock_movements`:** Separates stock change events (`product_id`, `change_qty`, `movement_type`, `reference_type`, `reference_id`) from `products` so current balance and historical movement reasons are cleanly separated.

---

## 3. Third Normal Form (3NF)

**Rule:** The table must be in **2NF**, and **no non-key attribute may be transitively dependent on the primary key** through another non-key attribute.

### How `gst_billing` satisfies 3NF
- **Category extraction (`categories`):** Extracting `(id, name, description)` from `products` eliminates the transitive dependency `product_id → category_name → category_description`.
- **Party extraction (`customers`, `suppliers`):** Invoices reference `customer_id` and purchases reference `supplier_id` so buyer/vendor addresses, GSTINs, and state codes are maintained in one place without repeating them on every invoice or purchase bill.
- **Seller configuration extraction (`business_settings`):** Seller GSTIN, legal name, state code, UPI VPA, bank details, and terms live in `business_settings` instead of being duplicated on each invoice.
- **User extraction (`users`):** Transactions reference `created_by` / `recorded_by`, and `users.created_by` tracks staff creation hierarchy via a self-referencing foreign key.
- **Why `credit_notes` is separate from `invoices`:** Under Indian GST law, issued tax invoices (especially settled ones) cannot be silently edited or deleted. Separating `credit_notes` and `credit_note_items` models returns and tax reductions as first-class immutable documents tied to `invoices(id)` and `invoice_items(id)`, avoiding null-filled return columns or transitive invoice dependencies.
- **Why `invoice_sequences` is separate from `invoices`:** Computing the next invoice number by scanning `invoices` causes lock contention and race conditions. A dedicated `invoice_sequences(prefix, fy, last_no)` table lets concurrent transactions increment `(prefix, fy)` atomically using `LAST_INSERT_ID(last_no + 1)` without scanning `invoices`.
- **Why `audit_logs` is separate from operational tables:** Storing `old_values`/`new_values` JSON snapshots in `audit_logs` keeps operational tables lean in 3NF while recording `INSERT`/`UPDATE`/`DELETE` history with `changed_by` (`@app_user_id`).

---

## 4. Justified Denormalization for Audit & GST Compliance

Certain redundant columns are intentionally preserved alongside 3NF and kept synchronized by database triggers or write transactions:

1. **Price, Cost, & Tax Rate Snapshots (`invoice_items`, `purchase_items`, `credit_note_items`):**
   - `invoice_items` stores `unit_price`, `discount_amount`, `gst_rate`, `taxable_amount`, `cgst_amount`, `sgst_amount`, `igst_amount`, and `line_total` at billing time.
   - If `products.selling_price` or `products.gst_rate` changes later, historical tax invoices and filed GSTR returns **must never** change retroactively.
2. **Derived Header Totals (`invoices`, `credit_notes`, `purchases`):**
   - `subtotal`, `cgst_amount`, `sgst_amount`, `igst_amount`, `total_tax`, `total_amount`, `paid_amount`, and `status` are maintained automatically by MySQL triggers (`trg_invoice_items_*`, `trg_payments_*`, `trg_credit_note_items_*`, `trg_purchase_items_*`, `trg_supplier_payments_*`).
   - This avoids aggregating child line items on every list/dashboard read while guaranteeing transactional consistency regardless of which client writes to the database.
3. **Derived Stock Level (`products.stock_qty`):**
   - Technically derivable as `SUM(stock_movements.change_qty)`, caching `stock_qty` on `products` (kept in sync by triggers) makes fast row-level `SELECT stock_qty ... FOR UPDATE` stock checks possible in `O(1)` during invoice checkout.
4. **Immutable Audit JSON Snapshots (`audit_logs.old_values`, `audit_logs.new_values`):**
   - Triggers serialize row state via `JSON_OBJECT(...)` (explicitly excluding `users.password_hash`) so historical values remain inspectable even after subsequent updates or deletions.
