# Entity-Relationship (ER) Diagram

The `gst_billing` database consists of **9 normalized InnoDB tables** supporting role-based access, B2B/B2C customer billing, HSN-tagged inventory, intra-state (`CGST + SGST`) vs. inter-state (`IGST`) tax computation, installment payments, and an immutable stock movement audit ledger.

```mermaid
erDiagram
    USERS {
        int id PK
        varchar username UK
        varchar full_name
        varchar email UK
        varchar password_hash
        enum role
        tinyint is_active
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

    CATEGORIES ||--o{ PRODUCTS : "categorizes"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "logs_changes"
    CUSTOMERS ||--o{ INVOICES : "billed_to"
    USERS ||--o{ INVOICES : "creates"
    USERS ||--o{ PAYMENTS : "records"
    INVOICES ||--|{ INVOICE_ITEMS : "contains"
    PRODUCTS ||--o{ INVOICE_ITEMS : "sold_in"
    INVOICES ||--o{ PAYMENTS : "settled_by"
```

## Key Foreign Key & Referential Integrity Rules

| Relationship | Delete Rule | Reason |
|---|---|---|
| `categories` → `products` | `ON DELETE RESTRICT` | Prevents deleting a category while products belong to it |
| `customers` → `invoices` | `ON DELETE RESTRICT` | Preserves legal tax invoice history; customer deletion is blocked if invoiced |
| `products` → `invoice_items` | `ON DELETE RESTRICT` | Prevents deleting a product that appears on past invoices |
| `invoices` → `invoice_items` | `ON DELETE CASCADE` | Line items belong exclusively to their parent invoice |
| `invoices` → `payments` | `ON DELETE RESTRICT` | Protects financial payment audit records |
| `users` → `invoices` / `payments` | `ON DELETE RESTRICT` | Preserves audit trail of who created invoices or recorded payments |
| `products` → `stock_movements` | `ON DELETE RESTRICT` | Protects inventory audit ledger entries |
