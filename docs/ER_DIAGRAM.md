# Entity-Relationship (ER) Diagram

The `gst_billing` database consists of **17 normalized InnoDB tables** supporting role-based access (`users`), seller configuration (`business_settings` with UPI QR & footer details), B2B/B2C billing, vendor purchases & Input Tax Credit (ITC), HSN-tagged inventory, intra-state (`CGST + SGST`) vs. inter-state (`IGST`) tax computation, installment payments, GST credit notes, concurrency-safe FY sequences, an immutable stock movement audit ledger, and trigger-driven row-level audit logs.

```mermaid
erDiagram
    USERS {
        int id PK
        varchar username UK
        varchar full_name
        varchar email UK
        varchar phone
        varchar password_hash
        enum role
        tinyint is_active
        int created_by FK
        timestamp created_at
        timestamp updated_at
    }

    BUSINESS_SETTINGS {
        int id PK
        varchar business_name
        varchar gstin UK
        varchar address
        varchar city
        varchar state
        char state_code
        varchar pincode
        varchar phone
        varchar email
        varchar invoice_prefix
        varchar upi_id
        mediumtext logo
        varchar bank_details
        text terms_and_conditions
        timestamp updated_at
    }

    CUSTOMERS {
        int id PK
        varchar name
        varchar company_name
        varchar gstin UK
        varchar email
        varchar phone
        varchar address
        varchar city
        varchar state
        char state_code
        varchar pincode
        timestamp created_at
        timestamp updated_at
    }

    CATEGORIES {
        int id PK
        varchar name UK
        varchar description
        timestamp created_at
    }

    PRODUCTS {
        int id PK
        int category_id FK
        varchar sku UK
        varchar name
        text description
        varchar hsn_code
        varchar unit
        decimal purchase_price
        decimal selling_price
        decimal gst_rate
        int stock_qty
        int reorder_level
        tinyint is_active
        timestamp created_at
        timestamp updated_at
    }

    INVOICES {
        int id PK
        varchar invoice_number UK
        int customer_id FK
        int created_by FK
        date invoice_date
        date due_date
        enum supply_type
        decimal subtotal
        decimal discount_amount
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal total_tax
        decimal total_amount
        decimal paid_amount
        enum status
        varchar notes
        timestamp created_at
        timestamp updated_at
    }

    INVOICE_ITEMS {
        int id PK
        int invoice_id FK
        int product_id FK
        int quantity
        decimal unit_price
        decimal discount_amount
        decimal gst_rate
        decimal taxable_amount
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal line_total
        timestamp created_at
    }

    PAYMENTS {
        int id PK
        int invoice_id FK
        date payment_date
        decimal amount
        enum payment_method
        varchar reference_number
        varchar notes
        int recorded_by FK
        timestamp created_at
    }

    STOCK_MOVEMENTS {
        int id PK
        int product_id FK
        int change_qty
        enum movement_type
        varchar reference_type
        int reference_id
        varchar notes
        timestamp created_at
    }

    INVOICE_SEQUENCES {
        varchar prefix PK
        varchar fy PK
        int last_no
    }

    CREDIT_NOTES {
        int id PK
        varchar credit_note_number UK
        int invoice_id FK
        int customer_id FK
        int created_by FK
        date note_date
        varchar reason
        decimal subtotal
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal total_tax
        decimal total_amount
        timestamp created_at
    }

    CREDIT_NOTE_ITEMS {
        int id PK
        int credit_note_id FK
        int invoice_item_id FK
        int product_id FK
        int quantity
        decimal taxable_amount
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal line_total
    }

    AUDIT_LOGS {
        bigint id PK
        varchar table_name
        int record_id
        enum action
        json old_values
        json new_values
        int changed_by FK
        timestamp changed_at
    }

    SUPPLIERS {
        int id PK
        varchar name
        varchar gstin UK
        varchar phone
        varchar email
        varchar address
        varchar city
        varchar state
        char state_code
        varchar pincode
        timestamp created_at
    }

    PURCHASES {
        int id PK
        varchar purchase_number UK
        int supplier_id FK
        int created_by FK
        date purchase_date
        varchar supplier_invoice_no
        enum supply_type
        decimal subtotal
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal total_tax
        decimal total_amount
        decimal paid_amount
        enum status
    }

    PURCHASE_ITEMS {
        int id PK
        int purchase_id FK
        int product_id FK
        int quantity
        decimal unit_cost
        decimal gst_rate
        decimal taxable_amount
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal line_total
    }

    SUPPLIER_PAYMENTS {
        int id PK
        int purchase_id FK
        decimal amount
        date payment_date
        enum payment_method
        varchar reference_number
        int recorded_by FK
    }

    USERS ||--o{ USERS : "creates"
    CATEGORIES ||--o{ PRODUCTS : "categorizes"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "logs_changes"
    CUSTOMERS ||--o{ INVOICES : "billed_to"
    USERS ||--o{ INVOICES : "creates"
    USERS ||--o{ PAYMENTS : "records"
    INVOICES ||--|{ INVOICE_ITEMS : "contains"
    PRODUCTS ||--o{ INVOICE_ITEMS : "sold_in"
    INVOICES ||--o{ PAYMENTS : "settled_by"
    INVOICES ||--o{ CREDIT_NOTES : "adjusted_by"
    CUSTOMERS ||--o{ CREDIT_NOTES : "receives"
    USERS ||--o{ CREDIT_NOTES : "issues"
    CREDIT_NOTES ||--|{ CREDIT_NOTE_ITEMS : "contains"
    INVOICE_ITEMS ||--o{ CREDIT_NOTE_ITEMS : "credited_for"
    PRODUCTS ||--o{ CREDIT_NOTE_ITEMS : "returned_in"
    USERS ||--o{ AUDIT_LOGS : "performs"
    SUPPLIERS ||--o{ PURCHASES : "supplies"
    USERS ||--o{ PURCHASES : "records"
    PURCHASES ||--|{ PURCHASE_ITEMS : "contains"
    PRODUCTS ||--o{ PURCHASE_ITEMS : "restocked_by"
    PURCHASES ||--o{ SUPPLIER_PAYMENTS : "paid_via"
    USERS ||--o{ SUPPLIER_PAYMENTS : "pays"
```

## Key Foreign Key & Referential Integrity Rules

| Relationship | Delete Rule | Reason |
|---|---|---|
| `users` → `users` (`created_by`) | `ON DELETE SET NULL` | Preserves staff account history cleanly if a creator admin changes |
| `categories` → `products` | `ON DELETE RESTRICT` | Prevents deleting a category while products belong to it |
| `customers` → `invoices` | `ON DELETE RESTRICT` | Preserves legal tax invoice history; customer deletion is blocked if invoiced |
| `products` → `invoice_items` | `ON DELETE RESTRICT` | Prevents deleting a product that appears on past invoices |
| `invoices` → `invoice_items` | `ON DELETE CASCADE` | Line items belong exclusively to their parent invoice |
| `invoices` → `payments` | `ON DELETE RESTRICT` | Protects financial payment audit records |
| `users` → `invoices` / `payments` / `credit_notes` | `ON DELETE RESTRICT` | Preserves audit trail of who created invoices, recorded payments, or issued credit notes |
| `invoices` → `credit_notes` | `ON DELETE RESTRICT` | Preserves GST credit note adjustments tied to issued tax invoices |
| `credit_notes` → `credit_note_items` | `ON DELETE CASCADE` | Credit note line items belong exclusively to their parent credit note |
| `invoice_items` → `credit_note_items` | `ON DELETE RESTRICT` | Prevents deleting original billed lines that have already been credited |
| `products` → `stock_movements` | `ON DELETE RESTRICT` | Protects inventory audit ledger entries |
| `suppliers` → `purchases` | `ON DELETE RESTRICT` | Preserves purchase bills and ITC history if a supplier has transactions |
| `purchases` → `purchase_items` | `ON DELETE CASCADE` | Purchase line items belong exclusively to their parent purchase bill |
| `products` → `purchase_items` | `ON DELETE RESTRICT` | Preserves historical purchase records for stocked products |
| `purchases` → `supplier_payments` | `ON DELETE RESTRICT` | Protects supplier payment audit records |
| `users` → `audit_logs` (`changed_by`) | `ON DELETE SET NULL` | Preserves audit log history even if a user record is removed |
