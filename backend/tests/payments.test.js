const request = require('supertest');
const app = require('../src/server');
const { loginUser } = require('./setup');

describe('Payments & Status Transitions', () => {
  let adminToken;
  let unpaidInvoiceId;
  let unpaidTotal;
  let cancelledInvoiceId;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');

    // Invoice #3 from schema.sql seed is UNPAID (total = 19352.00: 10*1200 + 2*2200 = 16400 + 18% = 19352)
    const inv3 = await request(app)
      .get('/api/invoices/3')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(inv3.status).toBe(200);
    unpaidInvoiceId = inv3.body.data.invoice.id;
    unpaidTotal = Number(inv3.body.data.invoice.total_amount);

    // Invoice #4 from schema.sql seed is UNPAID -> cancel it for the cancelled payment rejection test
    const cancelRes = await request(app)
      .patch('/api/invoices/4/cancel')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cancelRes.status).toBe(200);
    cancelledInvoiceId = 4;
  });

  it('marks invoice PARTIAL after partial payment', async () => {
    const res = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: unpaidInvoiceId,
        payment_date: '2026-12-01',
        amount: 5000,
        payment_method: 'UPI',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.invoice.status).toBe('PARTIAL');
    expect(Number(res.body.data.invoice.paid_amount)).toBe(5000);
  });

  it('rejects overpayment exceeding remaining balance_due', async () => {
    const overAmount = unpaidTotal; // already paid 5000, so full total exceeds balance
    const res = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: unpaidInvoiceId,
        payment_date: '2026-12-02',
        amount: overAmount,
        payment_method: 'BANK_TRANSFER',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('marks invoice PAID when remaining balance is settled in full', async () => {
    const remaining = Math.round((unpaidTotal - 5000) * 100) / 100;
    const res = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: unpaidInvoiceId,
        payment_date: '2026-12-03',
        amount: remaining,
        payment_method: 'CARD',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.invoice.status).toBe('PAID');
    expect(Number(res.body.data.invoice.paid_amount)).toBe(unpaidTotal);
  });

  it('rejects payment on a CANCELLED invoice', async () => {
    const res = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        invoice_id: cancelledInvoiceId,
        payment_date: '2026-12-03',
        amount: 100,
        payment_method: 'CASH',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
