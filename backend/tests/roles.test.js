const request = require('supertest');
const app = require('../src/server');
const { loginUser } = require('./setup');

describe('Role-Based Access Control (Admin vs Cashier)', () => {
  let adminToken;
  let cashierToken;
  let tempSupplierId;

  beforeAll(async () => {
    adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');
    cashierToken = await loginUser(app, 'priya', 'Staff@123', 'cashier');

    const supRes = await request(app)
      .post('/api/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Temp RBAC Supplier',
        gstin: '27AAACS5678G1Z2',
        phone: '9820099887',
        address: '10 Test Park',
        city: 'Pune',
        state: 'Maharashtra',
        state_code: '27',
        pincode: '411001',
      });
    expect(supRes.status).toBe(201);
    tempSupplierId = supRes.body.data.supplier.id;
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/invoices');
    expect(res.status).toBe(401);
  });

  it('blocks cashier from accessing /api/reports endpoints with 403', async () => {
    const r1 = await request(app)
      .get('/api/reports/dashboard')
      .set('Authorization', `Bearer ${cashierToken}`);
    const r2 = await request(app)
      .get('/api/reports/gstr3b-summary')
      .set('Authorization', `Bearer ${cashierToken}`);
    const r3 = await request(app)
      .get('/api/reports/gst-summary')
      .set('Authorization', `Bearer ${cashierToken}`);

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
    expect(r3.status).toBe(403);
  });

  it('blocks cashier from accessing /api/staff routes with 403', async () => {
    const listRes = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${cashierToken}`);
    const createRes = await request(app)
      .post('/api/staff')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ username: 'unauth', full_name: 'Unauth', phone: '9876543210', password: 'Password123' });
    const statusRes = await request(app)
      .patch('/api/staff/2/status')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ is_active: false });

    expect(listRes.status).toBe(403);
    expect(createRes.status).toBe(403);
    expect(statusRes.status).toBe(403);
  });

  it('blocks cashier from DELETE routes on products, customers, and suppliers with 403', async () => {
    const delProd = await request(app)
      .delete('/api/products/1')
      .set('Authorization', `Bearer ${cashierToken}`);
    const delCust = await request(app)
      .delete('/api/customers/1')
      .set('Authorization', `Bearer ${cashierToken}`);
    const delSup = await request(app)
      .delete(`/api/suppliers/${tempSupplierId}`)
      .set('Authorization', `Bearer ${cashierToken}`);

    expect(delProd.status).toBe(403);
    expect(delCust.status).toBe(403);
    expect(delSup.status).toBe(403);
  });

  it('allows admin to access reports, staff, and delete an unused supplier', async () => {
    const repRes = await request(app)
      .get('/api/reports/gstr3b-summary')
      .set('Authorization', `Bearer ${adminToken}`);
    const staffRes = await request(app)
      .get('/api/staff')
      .set('Authorization', `Bearer ${adminToken}`);
    const delSupRes = await request(app)
      .delete(`/api/suppliers/${tempSupplierId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(repRes.status).toBe(200);
    expect(staffRes.status).toBe(200);
    expect(delSupRes.status).toBe(200);
  });
});
