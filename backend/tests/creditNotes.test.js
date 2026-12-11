const request = require('supertest');
const app = require('../src/server');
const { loginUser, pool } = require('./setup');

describe('Credit Notes (Stock Return & Balance Adjustment)', () => {
  let adminToken;
  let freshInvoice;
  let firstLine;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');

    // Create a clean UNPAID invoice of 4 Monitors (product 1 @ 12500 + 18% GST)
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customer_id: 1,
        invoice_date: '2026-12-05',
        items: [{ product_id: 1, quantity: 4 }],
      });
    expect(invRes.status).toBe(201);
    freshInvoice = invRes.body.data.invoice;
    firstLine = invRes.body.data.items[0];
  });

  it('creates credit note, restores returned stock, and logs RETURN stock movement', async () => {
    const [stockBeforeRows] = await pool.query('SELECT stock_qty FROM products WHERE id = 1');
    const stockBefore = Number(stockBeforeRows[0].stock_qty);

    const cnRes = await request(app)
      .post('/api/credit-notes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: freshInvoice.id,
        note_date: '2026-12-06',
        reason: 'Defective monitor returned',
        items: [{ invoice_item_id: firstLine.id, quantity: 1 }],
      });

    expect(cnRes.status).toBe(201);
    const cn = cnRes.body.data.credit_note;
    expect(cn.credit_note_number).toMatch(/^CN\/2026-27\/\d{4}$/);
    expect(Number(cn.total_amount)).toBe(14750); // 12500 + 18% GST

    const [stockAfterRows] = await pool.query('SELECT stock_qty FROM products WHERE id = 1');
    expect(Number(stockAfterRows[0].stock_qty)).toBe(stockBefore + 1);

    const [movRows] = await pool.query(
      `SELECT change_qty, movement_type, reference_type
         FROM stock_movements
        WHERE reference_type = 'CREDIT_NOTE' AND reference_id = ?`,
      [cn.id],
    );
    expect(movRows).toHaveLength(1);
    expect(movRows[0].movement_type).toBe('RETURN');
    expect(Number(movRows[0].change_qty)).toBe(1);
  });

  it('reduces effective invoice balance_due by credit note amount and blocks excess payment', async () => {
    const invDetail = await request(app)
      .get(`/api/invoices/${freshInvoice.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invDetail.status).toBe(200);

    // 4 monitors = 59000; 1 returned = 14750; remaining balance_due = 44250
    expect(Number(invDetail.body.data.invoice.credit_notes_total)).toBe(14750);
    expect(Number(invDetail.body.data.invoice.balance_due)).toBe(44250);

    // Attempting to pay original 59000 must fail since balance after credit note is 44250
    const overPay = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: freshInvoice.id,
        payment_date: '2026-12-07',
        amount: 50000,
        payment_method: 'UPI',
      });
    expect(overPay.status).toBe(400);
  });

  it('rejects over-return exceeding remaining unreturned quantity', async () => {
    // 4 sold, 1 already returned -> 3 remaining, so returning 4 must fail
    const overCn = await request(app)
      .post('/api/credit-notes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: freshInvoice.id,
        note_date: '2026-12-07',
        reason: 'Over-return check',
        items: [{ invoice_item_id: firstLine.id, quantity: 4 }],
      });

    expect(overCn.status).toBe(400);
    expect(overCn.body.success).toBe(false);
  });
});
