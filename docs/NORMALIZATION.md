# Database Normalization Explanation (1NF, 2NF, 3NF)

The `gst_billing` schema is normalized up to **Third Normal Form (3NF)** to eliminate redundant storage, update anomalies, and insertion/deletion anomalies, while preserving intentional tax-compliance snapshots where legally required.

---

## 1. First Normal Form (1NF)

**Rule:** Every column must hold **atomic (indivisible) values**, there must be **no repeating groups or comma-separated lists**, and each table must have a **primary key**.

### How `gst_billing` satisfies 1NF
- Every table (`users`, `business_settings`, `customers`, `categories`, `products`, `invoices`, `invoice_items`, `payments`, `stock_movements`) defines an explicit `AUTO_INCREMENT` surrogate primary key (`id`).
- Invoice line items are **not** stored as comma-separated product IDs/quantities inside `invoices`; instead, each item is stored as its own atomic row in `invoice_items`.
- Multiple payments for a single invoice are **not** stored as repeating columns (`payment1`, `payment2`) inside `invoices`; each installment is a separate row in `payments`.
- Customer address fields (`address`, `city`, `state`, `state_code`, `pincode`) and user identifiers (`username`, `full_name`, `email`) are stored as distinct atomic columns.

---

## 2. Second Normal Form (2NF)

**Rule:** The table must be in **1NF**, and **every non-key attribute must be fully functionally dependent on the entire primary key** (no partial dependencies on part of a composite key).

### How `gst_billing` satisfies 2NF
- If `invoice_items` used a composite key `(invoice_id, product_id)` and stored `customer_id` or `invoice_date`, those columns would depend only on `invoice_id` (a partial dependency), and `product_name` or `hsn_code` would depend only on `product_id`.
- Instead:
  - Invoice-level attributes (`invoice_number`, `customer_id`, `invoice_date`, `supply_type`, `status`) live in `invoices`.
  - Product-level attributes (`sku`, `name`, `hsn_code`, `unit`, `category_id`) live in `products`.
  - `invoice_items` uses a single-column primary key `id` and only stores attributes dependent on that specific line item (`invoice_id`, `product_id`, `quantity`, `unit_price`, `taxable_amount`, `cgst_amount`, `sgst_amount`, `igst_amount`, `line_total`).
- Similarly, `stock_movements` isolates each stock change event (`product_id`, `change_qty`, `movement_type`, `reference_id`) from `products`, avoiding partial dependencies.

---

## 3. Third Normal Form (3NF)

**Rule:** The table must be in **2NF**, and **no non-key attribute may be transitively dependent on the primary key** through another non-key attribute.

### How `gst_billing` satisfies 3NF
- **Category extraction (`categories` table):** Storing `category_name` and `category_description` inside `products` would create a transitive dependency (`product_id → category_name → category_description`). Extracting `categories(id, name, description)` and referencing `products.category_id` removes duplication and update anomalies.
- **Customer extraction (`customers` table):** Storing `customer_name`, `customer_gstin`, `customer_state`, and `customer_state_code` directly in `invoices` would create transitive dependencies (`invoice_id → customer_id → customer_state_code`). Extracting `customers` ensures updating a customer's phone or address updates it in one place.
- **Seller profile extraction (`business_settings` table):** Seller `gstin`, `business_name`, and `state_code` are stored once in `business_settings` rather than repeated on every invoice row.
- **User extraction (`users` table):** `created_by` (in `invoices`) and `recorded_by` (in `payments`) reference `users.id` instead of duplicating staff names/emails across transactions.

---

## 4. Intentional Denormalization for Audit & GST Compliance

Two deliberate design choices exist alongside 3NF:
1. **Price & Tax Snapshot in `invoice_items` (`unit_price`, `gst_rate`, `cgst_amount`, `sgst_amount`, `igst_amount`):**
   - If a product's `selling_price` or `gst_rate` changes next month, previously issued tax invoices **must not** change retroactively. Storing the rate and tax values at the time of billing guarantees historical audit accuracy.
2. **Cached Header Totals in `invoices` (`subtotal`, `total_tax`, `total_amount`, `paid_amount`, `status`):**
   - Maintained automatically by MySQL triggers (`trg_invoice_items_*` and `trg_payments_*`) so dashboard/listing queries stay fast without scanning every child table on every read, while remaining consistent inside database transactions.
