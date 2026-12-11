const request = require('supertest');
const app = require('../src/server');
const { loginUser } = require('./setup');
const { buildUpiPaymentUri, generateInvoicePdfBuffer } = require('../src/utils/invoicePdfGenerator');

describe('Business Settings, UPI Payment QR & Invoice Email', () => {
  let adminToken;
  let cashierToken;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');
    cashierToken = await loginUser(app, 'priya', 'Staff@123', 'cashier');
  });

  it('builds a valid NPCI UPI payment QR string with pa, pn, am, cu=INR, and tn', () => {
    const uri = buildUpiPaymentUri({
      upiId: 'apextech@hdfcbank',
      businessName: 'Apex Tech Pvt Ltd',
      amount: 19352,
      invoiceNumber: 'INV/2026-27/0003',
    });

    expect(uri).toBe(
      'upi://pay?pa=apextech%40hdfcbank&pn=Apex%20Tech%20Pvt%20Ltd&am=19352.00&cu=INR&tn=INV%2F2026-27%2F0003',
    );
  });

  it('generates invoice PDF buffer for unpaid invoice with UPI QR, bank details, and terms', async () => {
    const detailRes = await request(app)
      .get('/api/invoices/3')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.smtp_configured).toBe(false);

    const pdfBuf = await generateInvoicePdfBuffer(detailRes.body.data);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.toString('utf8')).toContain('%PDF');

    const dlRes = await request(app)
      .get('/api/invoices/3/pdf')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-type']).toContain('application/pdf');
  });

  it('returns 503 on POST /api/invoices/:id/email when SMTP env vars are absent', async () => {
    const res = await request(app)
      .post('/api/invoices/3/email')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'buyer@example.com' });

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
  });

  it('restricts PUT /api/business-settings to admin and validates GSTIN + prefix', async () => {
    const cashierRes = await request(app)
      .put('/api/business-settings')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ business_name: 'Blocked' });
    expect(cashierRes.status).toBe(403);

    const badGstinRes = await request(app)
      .put('/api/business-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        business_name: 'Apex Tech',
        gstin: '27AABCA1234F1Z8', // bad checksum
        address: '402 BKC',
        city: 'Mumbai',
        state: 'Maharashtra',
        state_code: '27',
        pincode: '400051',
        phone: '+91-22-40012345',
        email: 'billing@apextech.in',
        invoice_prefix: 'INV',
      });
    expect(badGstinRes.status).toBe(400);

    const validRes = await request(app)
      .put('/api/business-settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        business_name: 'Apex Tech Updated Ltd.',
        gstin: '27AABCA1234F1Z9',
        address: '402, Trade Center, BKC',
        city: 'Mumbai',
        state: 'Maharashtra',
        state_code: '27',
        pincode: '400051',
        phone: '+91-22-40012345',
        email: 'billing@apextech.in',
        invoice_prefix: 'APEX',
        upi_id: 'apextech@icici',
        bank_details: 'ICICI Bank | A/c: 000105001234 | IFSC: ICIC0000001',
        terms_and_conditions: 'Payment due within 15 days.',
      });

    expect(validRes.status).toBe(200);
    expect(validRes.body.data.business.invoice_prefix).toBe('APEX');
    expect(validRes.body.data.business.upi_id).toBe('apextech@icici');
    expect(validRes.body.data.business.bank_details).toContain('ICICI Bank');
    expect(validRes.body.data.business.terms_and_conditions).toBe('Payment due within 15 days.');
  });
});
