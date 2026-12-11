const request = require('supertest');
const app = require('../src/server');
const { loginUser, pool } = require('./setup');

describe('Invoice Cancellation Rules', () => {
  let adminToken;
  let cashierToken;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');
    cashierToken = await loginUser(app, 'priya', 'Staff@123', 'cashier');
  });

  it('rejects invoice cancellation by cashier (admin only)', async () => {
    const res = await request(app)
      .patch('/api/invoices/3/cancel')
      .set('Authorization', `Bearer ${cashierToken}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('blocks cancellation when invoice has payments and advises credit note', async () => {
    // Invoice #1 is PAID; Invoice #2 is PARTIAL -> both have paid_amount > 0
    const res = await request(app)
      .patch('/api/invoices/2/cancel')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invoice has payments - issue a credit note instead');
  });

  it('cancels unpaid invoice as admin, sets CANCELLED status, and restores product stock', async () => {
    const [beforeRows] = await pool.query('SELECT stock_qty FROM products WHERE id = 2');
    const stockBeforeInvoice = Number(beforeRows[0].stock_qty);

    const createRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-09',
        items: [{ product_id: 2, quantity: 3 }],
      });
    expect(createRes.status).toBe(201);
    const invId = createRes.body.data.invoice.id;

    const [afterCreateRows] = await pool.query('SELECT stock_qty FROM products WHERE id = 2');
    expect(Number(afterCreateRows[0].stock_qty)).toBe(stockBeforeInvoice - 3);

    const cancelRes = await request(app)
      .patch(`/api/invoices/${invId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.invoice.status).toBe('CANCELLED');

    const [afterCancelRows] = await pool.query('SELECT stock_qty FROM products WHERE id = 2');
    expect(Number(afterCancelRows[0].stock_qty)).toBe(stockBeforeInvoice);
  });
});
