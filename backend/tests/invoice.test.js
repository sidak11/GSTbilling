const request = require('supertest');
const app = require('../src/server');
const { loginUser, pool } = require('./setup');

describe('Invoices & GST Calculations', () => {
  let adminToken;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');
  });

  it('computes INTRA_STATE tax split (CGST + SGST) when customer state matches seller state', async () => {
    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1, // Maharashtra (27) == Business (27)
        invoice_date: '2026-12-08',
        items: [{ product_id: 1, quantity: 2 }], // 2 * 12500 = 25000 @ 18%
      });

    expect(res.status).toBe(201);
    const inv = res.body.data.invoice;
    expect(inv.supply_type).toBe('INTRA_STATE');
    expect(Number(inv.subtotal)).toBe(25000);
    expect(Number(inv.cgst_amount)).toBe(2250);
    expect(Number(inv.sgst_amount)).toBe(2250);
    expect(Number(inv.igst_amount)).toBe(0);
    expect(Number(inv.total_tax)).toBe(4500);
    expect(Number(inv.total_amount)).toBe(29500);
  });

  it('computes INTER_STATE tax (IGST only) when customer state differs from seller state', async () => {
    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 2, // Karnataka (29) != Business (27)
        invoice_date: '2026-12-08',
        items: [{ product_id: 1, quantity: 2 }], // 2 * 12500 = 25000 @ 18%
      });

    expect(res.status).toBe(201);
    const inv = res.body.data.invoice;
    expect(inv.supply_type).toBe('INTER_STATE');
    expect(Number(inv.subtotal)).toBe(25000);
    expect(Number(inv.cgst_amount)).toBe(0);
    expect(Number(inv.sgst_amount)).toBe(0);
    expect(Number(inv.igst_amount)).toBe(4500);
    expect(Number(inv.total_tax)).toBe(4500);
    expect(Number(inv.total_amount)).toBe(29500);
  });

  it('applies invoice discount proportionally BEFORE GST tax calculation (GST Section 15)', async () => {
    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1, // INTRA_STATE
        invoice_date: '2026-12-09',
        discount_amount: 500,
        items: [
          { product_id: 1, quantity: 1 }, // 12500 @ 18%
          { product_id: 3, quantity: 10 }, // 3200 @ 12%
        ],
      });

    expect(res.status).toBe(201);
    const { invoice, items } = res.body.data;
    expect(items).toHaveLength(2);

    // Line discounts sum strictly to 500.00
    const lineDiscSum =
      Math.round((Number(items[0].discount_amount) + Number(items[1].discount_amount)) * 100) / 100;
    expect(lineDiscSum).toBe(500);

    // Gross 15700 - 500 discount = 15200 net taxable
    expect(Number(invoice.discount_amount)).toBe(500);
    expect(Number(invoice.subtotal)).toBe(15200);

    // Item 1: 12500 - 398.09 = 12101.91 -> 9% CGST = 1089.17, 9% SGST = 1089.17
    // Item 2: 3200 - 101.91 = 3098.09 -> 6% CGST = 185.89, 6% SGST = 185.89
    expect(Number(items[0].discount_amount)).toBe(398.09);
    expect(Number(items[0].taxable_amount)).toBe(12101.91);
    expect(Number(items[1].discount_amount)).toBe(101.91);
    expect(Number(items[1].taxable_amount)).toBe(3098.09);

    expect(Number(invoice.cgst_amount)).toBe(1275.06);
    expect(Number(invoice.sgst_amount)).toBe(1275.06);
    expect(Number(invoice.total_tax)).toBe(2550.12);
    expect(Number(invoice.total_amount)).toBe(17750.12);
  });

  it('rejects insufficient stock and rolls back the entire transaction cleanly', async () => {
    const [beforeProd1] = await pool.query('SELECT stock_qty FROM products WHERE id = 1');
    const [beforeInvCount] = await pool.query('SELECT COUNT(*) AS cnt FROM invoices');

    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-09',
        items: [
          { product_id: 1, quantity: 1 }, // enough stock
          { product_id: 6, quantity: 999 }, // insufficient stock
        ],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);

    const [afterProd1] = await pool.query('SELECT stock_qty FROM products WHERE id = 1');
    const [afterInvCount] = await pool.query('SELECT COUNT(*) AS cnt FROM invoices');
    expect(afterProd1[0].stock_qty).toBe(beforeProd1[0].stock_qty);
    expect(afterInvCount[0].cnt).toBe(beforeInvCount[0].cnt);
  });

  it('merges duplicate product_ids into a single invoice line with summed quantity', async () => {
    const res = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-09',
        items: [
          { product_id: 2, quantity: 2 },
          { product_id: 2, quantity: 3 },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.items).toHaveLength(1);
    expect(Number(res.body.data.items[0].quantity)).toBe(5);
    expect(Number(res.body.data.invoice.subtotal)).toBe(7500);
  });

  it('assigns sequential FY invoice numbers and resets counter on April 1 new FY', async () => {
    const r1 = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-10',
        items: [{ product_id: 3, quantity: 1 }],
      });
    const r2 = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-10',
        items: [{ product_id: 3, quantity: 1 }],
      });
    const rNewFy = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2027-04-01',
        items: [{ product_id: 3, quantity: 1 }],
      });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(rNewFy.status).toBe(201);

    const n1 = r1.body.data.invoice.invoice_number;
    const n2 = r2.body.data.invoice.invoice_number;
    const seq1 = Number(n1.split('/')[2]);
    const seq2 = Number(n2.split('/')[2]);
    expect(n1.startsWith('INV/2026-27/')).toBe(true);
    expect(seq2).toBe(seq1 + 1);
    expect(rNewFy.body.data.invoice.invoice_number).toBe('INV/2027-28/0001');
  });
});
