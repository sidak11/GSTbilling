const path = require('path');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
const pool = require('../config/db');
const { todayIST, shiftDateString, getIndianFinancialYear } = require('../utils/dateUtils');
const { round2 } = require('../utils/money');
const { createPurchaseInTransaction } = require('../controllers/purchaseController');

const today = todayIST();
const daysAgo = (days) => shiftDateString(today, -days);

/**
 * Idempotent seed script:
 * - 2 users (admin + staff with bcrypt hashes)
 * - 1 business_settings profile (Maharashtra, state_code = 27)
 * - 4 categories
 * - 10 products (with opening stock entries in stock_movements)
 * - 8 customers (mix of same-state 27 & other-state, with & without GSTIN)
 * - 15 invoices (with invoice_items triggering stock deduction + GST totals)
 * - Payments across invoices (PAID, PARTIAL, UNPAID, plus 1 CANCELLED invoice)
 */
const seedDatabase = async () => {
  const conn = await pool.getConnection();

  try {
    // Clear existing data in dependency order before starting insert transaction
    // (invoice_items is deleted BEFORE stock_movements because its delete trigger logs RETURN rows)
    await conn.query('DELETE FROM audit_logs');
    await conn.query('DELETE FROM supplier_payments');
    await conn.query('DELETE FROM purchase_items');
    await conn.query('DELETE FROM purchases');
    await conn.query('DELETE FROM suppliers');
    await conn.query('DELETE FROM credit_note_items');
    await conn.query('DELETE FROM credit_notes');
    await conn.query('DELETE FROM payments');
    await conn.query('DELETE FROM invoice_items');
    await conn.query('DELETE FROM stock_movements');
    await conn.query('DELETE FROM invoices');
    await conn.query('DELETE FROM invoice_sequences');
    await conn.query('DELETE FROM products');
    await conn.query('DELETE FROM categories');
    await conn.query('DELETE FROM customers');
    await conn.query('DELETE FROM business_settings');
    await conn.query('DELETE FROM users');

    // Reset AUTO_INCREMENT counters for deterministic IDs
    for (const table of [
      'users',
      'business_settings',
      'customers',
      'categories',
      'products',
      'invoices',
      'invoice_items',
      'payments',
      'credit_notes',
      'credit_note_items',
      'suppliers',
      'purchases',
      'purchase_items',
      'supplier_payments',
      'stock_movements',
      'audit_logs',
    ]) {
      await conn.query(`ALTER TABLE ${table} AUTO_INCREMENT = 1`);
    }

    await conn.beginTransaction();

    // 1. Users
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const staffHash = await bcrypt.hash('Staff@123', 10);

    await conn.query(
      `INSERT INTO users (id, username, full_name, email, password_hash, role, is_active) VALUES
        (1, 'admin', 'Aarav Sharma', 'admin@gstbilling.in', ?, 'admin', 1),
        (2, 'priya', 'Priya Nair', 'priya@gstbilling.in', ?, 'cashier', 1)`,
      [adminHash, staffHash],
    );

    // 2. Business Settings (Seller in Maharashtra - State Code 27)
    await conn.query(
      `INSERT INTO business_settings
        (id, business_name, gstin, address, city, state, state_code, pincode, phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions)
       VALUES
        (1, 'Apex Tech & Office Solutions Pvt. Ltd.', '27AABCA1234F1Z9', '402, Trade Center, Bandra Kurla Complex', 'Mumbai', 'Maharashtra', '27', '400051', '+91-22-40012345', 'billing@apextech.in', 'INV', 'apextech@hdfcbank', NULL, 'HDFC Bank, BKC Branch | A/c No: 50200012345678 | IFSC: HDFC0000060', ?)`,
      ['1. Goods once sold will not be returned without a valid GST Credit Note.\n2. All disputes subject to Mumbai jurisdiction.'],
    );

    // 3. Categories (4 categories)
    await conn.query(
      `INSERT INTO categories (id, name, description) VALUES
        (1, 'IT Hardware', 'Laptops, monitors, networking gear, and peripherals'),
        (2, 'Office Stationery', 'Paper reams, printer consumables, and desk supplies'),
        (3, 'Software & Licenses', 'Business software subscriptions and security suites'),
        (4, 'Office Furniture', 'Ergonomic chairs, desks, and storage units')`,
    );

    // 4. Customers (8 customers: mix of state_code 27 & other states, B2B with GSTIN & B2C without GSTIN)
    const customers = [
      [1, 'Rohan Deshmukh', 'Sahyadri Digital Studio', '27AAACS5678G1Z2', 'accounts@sahyadridigital.in', '9820112233', '14, FC Road, Shivajinagar', 'Pune', 'Maharashtra', '27', '411004'],
      [2, 'Ananya Iyer', 'Kaveri Logistics LLP', '29AABCK9012H1ZJ', 'finance@kaverilogistics.in', '9845098765', '88, Indiranagar 100 Feet Road', 'Bengaluru', 'Karnataka', '29', '560038'],
      [3, 'Vikram Malhotra', 'Capital MedTech Pvt. Ltd.', '07AAACV3456J1Z6', 'procurement@capitalmedtech.in', '9811223344', '21, Nehru Place', 'New Delhi', 'Delhi', '07', '110019'],
      [4, 'Meera Patel', null, null, 'meera.patel@gmail.com', '9825011223', '7, Linking Road, Bandra West', 'Mumbai', 'Maharashtra', '27', '400050'],
      [5, 'Karan Singhania', 'Narmada Agro Traders', '24AAACN4321K1ZQ', 'billing@narmadaagro.in', '9879012345', '305, CG Road, Navrangpura', 'Ahmedabad', 'Gujarat', '24', '380009'],
      [6, 'Divya Krishnan', 'Marina Design Works', '33AAACM7890L1Z2', 'hello@marinadesign.in', '9840122334', '42, Anna Salai, Teynampet', 'Chennai', 'Tamil Nadu', '33', '600018'],
      [7, 'Siddharth Joshi', null, null, 'siddharth.j@example.in', '9890011223', '12, Sitabuldi Main Road', 'Nagpur', 'Maharashtra', '27', '440012'],
      [8, 'Neha Verma', null, null, 'neha.verma@example.in', '9910055667', '19, Sector 18 Market', 'Noida', 'Uttar Pradesh', '09', '201301'],
    ];

    await conn.query(
      `INSERT INTO customers
        (id, name, company_name, gstin, email, phone, address, city, state, state_code, pincode)
       VALUES ?`,
      [customers],
    );

    // 5. Products (10 products across 4 categories & multiple GST slabs: 0, 5, 12, 18, 28)
    const products = [
      [1, 1, 'ITH-MON-24', '24-inch IPS Full HD Monitor', '24-inch anti-glare IPS office monitor with HDMI/DP', '85285200', 'PCS', 9200.00, 12500.00, 18.00, 45, 8, 1],
      [2, 1, 'ITH-KBD-01', 'Wireless Keyboard & Mouse Combo', '2.4GHz silent wireless keyboard and optical mouse', '84716090', 'SET', 950.00, 1500.00, 18.00, 65, 10, 1],
      [3, 2, 'OFF-PPR-A4', 'A4 Copier Paper 75 GSM (500 Sheets)', 'High-brightness multipurpose A4 printing paper ream', '48025690', 'REAM', 210.00, 320.00, 12.00, 220, 30, 1],
      [4, 2, 'OFF-TNR-88', 'Laser Printer Toner Cartridge 88A', 'Black monochrome laser toner cartridge (~1500 pages)', '84439959', 'PCS', 1400.00, 2200.00, 18.00, 12, 10, 1],
      [5, 3, 'SFT-AV-1YR', 'Endpoint Security License (1 Year)', 'Annual business antivirus & firewall license per seat', '998314', 'LIC', 700.00, 1200.00, 18.00, 100, 15, 1],
      [6, 4, 'FUR-CHR-02', 'Ergonomic Mesh Office Chair', 'Adjustable lumbar support mid-back mesh office chair', '94013000', 'PCS', 5400.00, 7800.00, 18.00, 10, 5, 1],
      [7, 1, 'ITH-SSD-1T', '1TB NVMe M.2 Solid State Drive', 'High-speed PCIe Gen4 internal SSD', '84717020', 'PCS', 4200.00, 5900.00, 18.00, 30, 8, 1],
      [8, 2, 'OFF-NBK-05', 'Printed GST Invoice Register Book', 'Bound accounting & tax register ledger book', '48201010', 'PCS', 90.00, 150.00, 5.00, 90, 20, 1],
      [9, 3, 'SFT-EBOOK', 'GST Compliance Reference Manual', 'Printed GST rules & HSN handbook (tax-exempt)', '49011010', 'PCS', 180.00, 300.00, 0.00, 40, 10, 1],
      [10, 4, 'FUR-DSK-04', 'Executive Modular Workstation Desk', '150cm engineered wood & steel workstation desk', '94031090', 'PCS', 9800.00, 14500.00, 28.00, 8, 4, 1],
    ];

    await conn.query(
      `INSERT INTO products
        (id, category_id, sku, name, description, hsn_code, unit, purchase_price, selling_price, gst_rate, stock_qty, reorder_level, is_active)
       VALUES ?`,
      [products],
    );

    // Opening stock movements for all 10 products
    const openingMovements = products.map((p) => [
      p[0],
      p[10],
      'OPENING',
      'SEED',
      p[0],
      'Initial seed stock',
    ]);
    await conn.query(
      `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
       VALUES ?`,
      [openingMovements],
    );

    const customerStateMap = new Map(customers.map((c) => [c[0], c[9]]));
    const productMetaMap = new Map(
      products.map((p) => [p[0], { price: p[8], gstRate: p[9] }]),
    );

    // 6. 15 Invoices across multiple months including today (INV/<FY>/<seq>)
    const invoiceSpecs = [
      { id: 1, cust: 1, user: 1, date: '2026-09-12', due: '2026-09-27', disc: 0, payMode: 'FULL', items: [[1, 2], [2, 4]] },
      { id: 2, cust: 2, user: 2, date: '2026-09-24', due: '2026-10-09', disc: 0, payMode: 'FULL', items: [[3, 20], [5, 8]] },
      { id: 3, cust: 3, user: 1, date: '2026-10-06', due: '2026-10-21', disc: 0, payMode: 'FULL', items: [[7, 3], [4, 2]] },
      { id: 4, cust: 4, user: 2, date: '2026-10-18', due: '2026-11-02', disc: 0, payMode: 'FULL', items: [[1, 1], [8, 10]] },
      { id: 5, cust: 5, user: 1, date: '2026-10-28', due: '2026-11-12', disc: 500, payMode: 'FULL', items: [[6, 2], [2, 5]] },
      { id: 6, cust: 6, user: 2, date: '2026-11-04', due: '2026-11-19', disc: 0, payMode: 'PARTIAL', items: [[10, 1], [1, 2]] },
      { id: 7, cust: 7, user: 1, date: '2026-11-14', due: '2026-11-29', disc: 0, payMode: 'FULL', items: [[3, 15], [9, 4]] },
      { id: 8, cust: 8, user: 2, date: '2026-11-21', due: '2026-12-06', disc: 0, payMode: 'PARTIAL', items: [[5, 6], [2, 3]] },
      { id: 9, cust: 1, user: 1, date: '2026-11-28', due: '2026-12-13', disc: 0, payMode: 'FULL', items: [[7, 4], [4, 2]] },
      { id: 10, cust: 2, user: 2, date: '2026-12-02', due: '2026-12-17', disc: 200, payMode: 'PARTIAL', items: [[6, 2], [3, 25]] },
      { id: 11, cust: 3, user: 1, date: '2026-12-05', due: '2026-12-20', disc: 0, payMode: 'UNPAID', items: [[10, 2], [5, 10]] },
      { id: 12, cust: 4, user: 2, date: '2026-12-07', due: '2026-12-22', disc: 0, payMode: 'UNPAID', items: [[1, 2], [4, 3]] },
      { id: 13, cust: 5, user: 1, date: '2026-12-09', due: '2026-12-24', disc: 0, payMode: 'PARTIAL', items: [[7, 3], [8, 12]] },
      { id: 14, cust: 6, user: 2, date: today, due: daysAgo(-15), disc: 0, payMode: 'UNPAID', items: [[6, 2], [2, 4]] },
      { id: 15, cust: 1, user: 1, date: today, due: daysAgo(-15), disc: 0, payMode: 'FULL', items: [[1, 1], [3, 10], [9, 2]] },
    ];

    const paymentMethods = ['UPI', 'BANK_TRANSFER', 'CARD', 'CASH', 'CHEQUE'];
    const fyCounters = new Map();
    let paymentSeq = 1;

    for (const spec of invoiceSpecs) {
      const custState = customerStateMap.get(spec.cust);
      const isInterstate = custState !== '27';
      const supplyType = isInterstate ? 'INTER_STATE' : 'INTRA_STATE';
      const fy = getIndianFinancialYear(spec.date);
      const nextNo = (fyCounters.get(fy) || 0) + 1;
      fyCounters.set(fy, nextNo);
      const invoiceNumber = `INV/${fy}/${String(nextNo).padStart(4, '0')}`;

      await conn.query(
        `INSERT INTO invoices
          (id, invoice_number, customer_id, created_by, invoice_date, due_date, supply_type, discount_amount, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          spec.id,
          invoiceNumber,
          spec.cust,
          spec.user,
          spec.date,
          spec.due,
          supplyType,
          spec.disc,
          `${supplyType === 'INTER_STATE' ? 'Inter-state' : 'Intra-state'} GST tax invoice`,
        ],
      );

      // Compute pre-discount gross amounts and distribute invoice discount proportionally
      const itemDrafts = spec.items.map(([prodId, qty]) => {
        const meta = productMetaMap.get(prodId);
        const gross = round2(meta.price * qty);
        return { prodId, qty, price: meta.price, gstRate: meta.gstRate, gross };
      });
      const preDiscountTotal = round2(itemDrafts.reduce((sum, it) => sum + it.gross, 0));

      let allocatedDisc = 0;
      let grandTotal = 0;

      for (let idx = 0; idx < itemDrafts.length; idx += 1) {
        const item = itemDrafts[idx];
        let lineDisc = 0;
        if (spec.disc > 0 && preDiscountTotal > 0) {
          if (idx === itemDrafts.length - 1) {
            lineDisc = round2(spec.disc - allocatedDisc);
          } else {
            lineDisc = Math.min(
              item.gross,
              round2((item.gross / preDiscountTotal) * spec.disc),
              round2(spec.disc - allocatedDisc),
            );
            allocatedDisc = round2(allocatedDisc + lineDisc);
          }
        }

        const taxable = round2(item.gross - lineDisc);
        const cgst = isInterstate ? 0 : round2((taxable * item.gstRate) / 200);
        const sgst = isInterstate ? 0 : round2((taxable * item.gstRate) / 200);
        const igst = isInterstate ? round2((taxable * item.gstRate) / 100) : 0;
        const lineTotal = round2(taxable + cgst + sgst + igst);
        grandTotal = round2(grandTotal + lineTotal);

        await conn.query(
          `INSERT INTO invoice_items
            (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate, taxable_amount, cgst_amount, sgst_amount, igst_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [spec.id, item.prodId, item.qty, item.price, lineDisc, item.gstRate, taxable, cgst, sgst, igst, lineTotal],
        );
      }

      if (spec.payMode === 'FULL') {
        const firstPart = round2(grandTotal * 0.6);
        const secondPart = round2(grandTotal - firstPart);
        const m1 = paymentMethods[paymentSeq % paymentMethods.length];
        const m2 = paymentMethods[(paymentSeq + 1) % paymentMethods.length];

        await conn.query(
          `INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [spec.id, spec.date, firstPart, m1, `REF-SEED-${1000 + paymentSeq++}`, 'Initial installment', spec.user],
        );
        await conn.query(
          `INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [spec.id, spec.date, secondPart, m2, `REF-SEED-${1000 + paymentSeq++}`, 'Final settlement', spec.user],
        );
      } else if (spec.payMode === 'PARTIAL') {
        const partialAmt = round2(grandTotal * 0.4);
        const method = paymentMethods[paymentSeq % paymentMethods.length];

        await conn.query(
          `INSERT INTO payments (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [spec.id, spec.date, partialAmt, method, `REF-SEED-${1000 + paymentSeq++}`, 'Advance partial payment', spec.user],
        );
      }
    }

    const seqRows = Array.from(fyCounters.entries()).map(([fy, lastNo]) => ['INV', fy, lastNo]);
    await conn.query(
      'INSERT INTO invoice_sequences (prefix, fy, last_no) VALUES ?',
      [seqRows],
    );

    // 7. Seed 3 Suppliers (1 intra-state Maharashtra, 2 inter-state)
    await conn.query(
      `INSERT INTO suppliers (id, name, gstin, phone, email, address, city, state, state_code, pincode) VALUES
        (1, 'TechSource India Distributors', '27AAACT1122M1ZH', '9820334455', 'sales@techsource.in', '210, Lamington Road, Grant Road', 'Mumbai', 'Maharashtra', '27', '400007'),
        (2, 'Deccan Paper & Print Mills', '29AAACS3344N1Z0', '9845112233', 'orders@deccanpaper.in', '45, Peenya Industrial Area', 'Bengaluru', 'Karnataka', '29', '560058'),
        (3, 'NorthStar Office Ergonomics', '07AAACN5566P1ZV', '9811445566', 'billing@northstaroffice.in', '78, Okhla Phase II', 'New Delhi', 'Delhi', '07', '110020')`,
    );

    // 8. Seed 3 Purchases (triggers update stock_qty, purchase_price, stock_movements & ITC)
    const p1 = await createPurchaseInTransaction(conn, {
      supplierId: 1,
      userId: 1,
      purchaseDate: '2026-10-10',
      supplierInvoiceNo: 'TSD/26-27/401',
      notes: 'Intra-state IT hardware restock',
      items: [
        { product_id: 1, quantity: 5, unit_cost: 9200.00, gst_rate: 18 },
        { product_id: 2, quantity: 10, unit_cost: 950.00, gst_rate: 18 },
      ],
    });
    const p2 = await createPurchaseInTransaction(conn, {
      supplierId: 2,
      userId: 1,
      purchaseDate: '2026-11-12',
      supplierInvoiceNo: 'DPM/26-27/118',
      notes: 'Inter-state paper & register stock',
      items: [
        { product_id: 3, quantity: 25, unit_cost: 210.00, gst_rate: 12 },
        { product_id: 8, quantity: 20, unit_cost: 90.00, gst_rate: 5 },
      ],
    });
    await createPurchaseInTransaction(conn, {
      supplierId: 3,
      userId: 2,
      purchaseDate: '2026-12-03',
      supplierInvoiceNo: 'NSO/26-27/77',
      notes: 'Inter-state SSD & software licenses',
      items: [
        { product_id: 7, quantity: 6, unit_cost: 4200.00, gst_rate: 18 },
        { product_id: 5, quantity: 10, unit_cost: 700.00, gst_rate: 18 },
      ],
    });

    // Seed supplier payments on purchases 1 and 2 (purchase 3 remains UNPAID)
    const [[p1Row]] = await conn.query('SELECT total_amount FROM purchases WHERE id = ?', [p1.purchaseId]);
    await conn.query(
      `INSERT INTO supplier_payments (purchase_id, amount, payment_date, payment_method, reference_number, notes, recorded_by)
       VALUES (?, ?, '2026-10-15', 'BANK_TRANSFER', 'NEFT-SUP-101', 'Full settlement', 1)`,
      [p1.purchaseId, p1Row.total_amount],
    );
    await conn.query(
      `INSERT INTO supplier_payments (purchase_id, amount, payment_date, payment_method, reference_number, notes, recorded_by)
       VALUES (?, 3500.00, '2026-11-18', 'UPI', 'UPI-SUP-202', 'Partial supplier payment', 1)`,
      [p2.purchaseId],
    );

    await conn.commit();

    const [[counts]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users) AS users,
        (SELECT COUNT(*) FROM customers) AS customers,
        (SELECT COUNT(*) FROM suppliers) AS suppliers,
        (SELECT COUNT(*) FROM categories) AS categories,
        (SELECT COUNT(*) FROM products) AS products,
        (SELECT COUNT(*) FROM invoices) AS invoices,
        (SELECT COUNT(*) FROM purchases) AS purchases,
        (SELECT COUNT(*) FROM payments) AS payments,
        (SELECT COUNT(*) FROM v_low_stock) AS low_stock_alerts
    `);

    console.log('Seed completed successfully:', counts);
  } catch (err) {
    await conn.rollback();
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
};

seedDatabase();
