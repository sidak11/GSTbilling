const request = require('supertest');
const app = require('../src/server');
const { loginUser, pool } = require('./setup');
const { clearUserAuthCache } = require('../src/middleware/authMiddleware');

describe('Authentication & Rate Limiting', () => {
  it('logs in admin successfully and returns JWT without password_hash', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'Admin@123', role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.username).toBe('admin');
    expect(res.body.data.user.role).toBe('admin');
    expect(res.body.data.user.password_hash).toBeUndefined();
  });

  it('rejects wrong password with 401', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'WrongPassword!1', role: 'admin' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects role mismatch between selected role and database role', async () => {
    const adminAsStaff = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'Admin@123', role: 'cashier' });
    expect(adminAsStaff.status).toBe(403);

    const staffAsAdmin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'priya', password: 'Staff@123', role: 'admin' });
    expect(staffAsAdmin.status).toBe(403);
  });

  it('rejects deactivated user at login and invalidates active JWT mid-session', async () => {
    const adminToken = await loginUser(app, 'admin', 'Admin@123', 'admin');
    const staffToken = await loginUser(app, 'priya', 'Staff@123', 'cashier');

    // Deactivate priya via admin endpoint (which also clears auth cache)
    const deactRes = await request(app)
      .patch('/api/staff/2/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false });
    expect(deactRes.status).toBe(200);

    // Existing token must immediately be rejected with 401 'Account deactivated'
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(meRes.status).toBe(401);
    expect(meRes.body.message).toMatch(/deactivated/i);

    // Fresh login attempt by deactivated user is also rejected
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'priya', password: 'Staff@123', role: 'cashier' });
    expect(loginRes.status).toBe(403);

    // Reactivate priya cleanly
    await pool.query('UPDATE users SET is_active = 1 WHERE id = 2');
    clearUserAuthCache(2);
  });

  it('enforces login rate limit (429 after 10 attempts)', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: 'admin', password: 'WrongPassword!1', role: 'admin' });
      statuses.push(res.status);
    }

    expect(statuses).toContain(429);
    expect(statuses[statuses.length - 1]).toBe(429);
  });
});
