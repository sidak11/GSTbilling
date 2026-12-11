const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { clearUserAuthCache } = require('../middleware/authMiddleware');
const { todayIST, shiftDateString } = require('../utils/dateUtils');
const {
  validatePositiveId,
  requireString,
  validateOptionalEmail,
  validateDateString,
} = require('../utils/validators');
const {
  buildStaffListSql,
  STAFF_PROFILE_SQL,
  STAFF_STATS_SQL,
  STAFF_TOP_CUSTOMERS_SQL,
  STAFF_TOP_PRODUCTS_SQL,
  buildStaffSalesWhere,
  buildStaffSalesCountSql,
  buildStaffSalesInvoiceIdsSql,
  buildStaffSalesItemsByInvoiceIdsSql,
  buildStaffSalesExportSql,
  buildStaffPerformanceSql,
} = require('../queries/staff.sql');

const TEN_DIGIT_PHONE_REGEX = /^[0-9]{10}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,80}$/;

const validateStaffPhone = (value) => {
  const normalized = typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
  if (!TEN_DIGIT_PHONE_REGEX.test(normalized)) {
    throw new AppError('Phone number must be exactly 10 digits', 400);
  }
  return normalized;
};

const validateStaffPassword = (value) => {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8) {
    throw new AppError('Password must be at least 8 characters', 400);
  }
  if (password.length > 200) {
    throw new AppError('Password must be at most 200 characters', 400);
  }
  return password;
};

const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str) && Number.isNaN(Number(str))) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * GET /api/staff
 * List staff members from v_staff_summary with optional ?search= and ?status=active|inactive.
 */
const listStaff = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';

    let statusFilter = null;
    if (rawStatus) {
      if (rawStatus === 'active') statusFilter = 1;
      else if (rawStatus === 'inactive') statusFilter = 0;
      else throw new AppError("status filter must be 'active' or 'inactive'", 400);
    }

    const params = [];
    if (search) {
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    if (statusFilter !== null) {
      params.push(statusFilter);
    }

    const sql = buildStaffListSql({
      hasSearch: Boolean(search),
      hasStatus: statusFilter !== null,
    });

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, { staff: rows }, 'Staff list fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/staff
 * Create a new cashier staff user with bcrypt-hashed password and created_by = admin's user_id.
 */
const createStaff = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const fullName = requireString(req.body?.full_name, 'Full name', 100);
    const username = requireString(req.body?.username, 'Username', 80);
    if (!USERNAME_REGEX.test(username)) {
      throw new AppError(
        'Username must be 3-80 characters using letters, numbers, dots, underscores, or hyphens',
        400,
      );
    }

    const phone = validateStaffPhone(req.body?.phone);
    const email = validateOptionalEmail(req.body?.email);
    const password = validateStaffPassword(
      req.body?.password !== undefined ? req.body.password : req.body?.temporary_password,
    );

    const passwordHash = await bcrypt.hash(password, 10);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [result] = await conn.query(
      `INSERT INTO users
        (username, full_name, email, phone, password_hash, role, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, 'cashier', 1, ?)`,
      [username, fullName, email, phone, passwordHash, req.user.user_id],
    );

    await conn.commit();

    const [rows] = await pool.query(STAFF_PROFILE_SQL, [result.insertId]);
    return sendSuccess(res, { staff: rows[0] }, 'Staff account created successfully', 201);
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      const msg = String(err.sqlMessage || '').toLowerCase();
      if (msg.includes('uq_users_email') || msg.includes('email')) {
        return next(new AppError('A user with this email already exists', 409));
      }
      return next(new AppError('A user with this username already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PUT /api/staff/:id
 * Edit staff full_name, phone, and email.
 */
const updateStaff = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = validatePositiveId(req.params.id, 'staff ID');

    const [existing] = await conn.query(
      "SELECT id, role FROM users WHERE id = ? AND role = 'cashier' LIMIT 1",
      [id],
    );
    if (existing.length === 0) {
      throw new AppError('Staff member not found', 404);
    }

    const fullName = requireString(req.body?.full_name, 'Full name', 100);
    const phone = validateStaffPhone(req.body?.phone);
    const email = validateOptionalEmail(req.body?.email);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    await conn.query(
      `UPDATE users
          SET full_name = ?,
              phone = ?,
              email = ?
        WHERE id = ? AND role = 'cashier'`,
      [fullName, phone, email, id],
    );

    await conn.commit();

    const [rows] = await pool.query(STAFF_PROFILE_SQL, [id]);
    return sendSuccess(res, { staff: rows[0] }, 'Staff profile updated successfully');
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A user with this email already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PATCH /api/staff/:id/status
 * Activate or deactivate a staff user (soft delete only; admin cannot deactivate themselves).
 */
const updateStaffStatus = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = validatePositiveId(req.params.id, 'staff ID');

    if (id === Number(req.user.user_id)) {
      throw new AppError('Administrators cannot deactivate their own account', 400);
    }

    const rawActive = req.body?.is_active;
    if (
      rawActive !== true &&
      rawActive !== false &&
      rawActive !== 1 &&
      rawActive !== 0
    ) {
      throw new AppError('is_active must be a boolean (true or false)', 400);
    }

    const isActive = rawActive === true || rawActive === 1 ? 1 : 0;

    const [existing] = await conn.query(
      "SELECT id, full_name FROM users WHERE id = ? AND role = 'cashier' LIMIT 1",
      [id],
    );
    if (existing.length === 0) {
      throw new AppError('Staff member not found', 404);
    }

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    await conn.query("UPDATE users SET is_active = ? WHERE id = ? AND role = 'cashier'", [
      isActive,
      id,
    ]);
    await conn.commit();
    clearUserAuthCache(id);

    const [rows] = await pool.query(STAFF_PROFILE_SQL, [id]);
    return sendSuccess(
      res,
      { staff: rows[0] },
      isActive ? 'Staff account activated' : 'Staff account deactivated',
    );
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PATCH /api/staff/:id/password
 * Admin resets a staff user's password (min 8 chars, bcrypt).
 */
const resetStaffPassword = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = validatePositiveId(req.params.id, 'staff ID');

    const [existing] = await conn.query(
      "SELECT id, username FROM users WHERE id = ? AND role = 'cashier' LIMIT 1",
      [id],
    );
    if (existing.length === 0) {
      throw new AppError('Staff member not found', 404);
    }

    const password = validateStaffPassword(
      req.body?.password !== undefined ? req.body.password : req.body?.new_password,
    );
    const passwordHash = await bcrypt.hash(password, 10);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    await conn.query("UPDATE users SET password_hash = ? WHERE id = ? AND role = 'cashier'", [
      passwordHash,
      id,
    ]);
    await conn.commit();
    clearUserAuthCache(id);

    return sendSuccess(
      res,
      { user_id: id, username: existing[0].username },
      'Staff password reset successfully',
    );
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * GET /api/staff/:id
 * Return staff profile plus sales stats, top 3 customers, and top 3 products sold.
 */
const getStaffById = async (req, res, next) => {
  try {
    const id = validatePositiveId(req.params.id, 'staff ID');

    const [profileRows] = await pool.query(STAFF_PROFILE_SQL, [id]);
    if (profileRows.length === 0) {
      throw new AppError('Staff member not found', 404);
    }

    const [[statsRow], [topCustomers], [topProducts]] = await Promise.all([
      pool.query(STAFF_STATS_SQL, [id]),
      pool.query(STAFF_TOP_CUSTOMERS_SQL, [id]),
      pool.query(STAFF_TOP_PRODUCTS_SQL, [id]),
    ]);

    const rawStats = statsRow[0] || {};
    return sendSuccess(
      res,
      {
        staff: profileRows[0],
        stats: {
          total_invoices: Number(rawStats.total_invoices || 0),
          total_sales: Number(rawStats.total_sales || 0),
          average_invoice_value: Number(rawStats.average_invoice_value || 0),
        },
        top_customers: topCustomers.map((c) => ({
          ...c,
          invoice_count: Number(c.invoice_count),
          total_spent: Number(c.total_spent),
        })),
        top_products: topProducts.map((p) => ({
          ...p,
          units_sold: Number(p.units_sold),
          total_revenue: Number(p.total_revenue),
        })),
      },
      'Staff profile fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/staff/sales
 * Sales log from v_staff_sales_log grouped by invoice, with filters, pagination, and CSV export.
 */
const getStaffSalesLog = async (req, res, next) => {
  try {
    const rawStaffId = req.query.staff_id;
    const staffId =
      rawStaffId !== undefined && rawStaffId !== ''
        ? validatePositiveId(rawStaffId, 'staff_id')
        : null;

    const rawCustomerId = req.query.customer_id;
    const customerId =
      rawCustomerId !== undefined && rawCustomerId !== ''
        ? validatePositiveId(rawCustomerId, 'customer_id')
        : null;

    const fromDate = validateDateString(req.query.from, 'from', false);
    const toDate = validateDateString(req.query.to, 'to', false);
    if (fromDate && toDate && fromDate > toDate) {
      throw new AppError('from date cannot be later than to date', 400);
    }

    const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    if (status && !['UNPAID', 'PARTIAL', 'PAID', 'CANCELLED'].includes(status)) {
      throw new AppError('Invalid status filter', 400);
    }

    const format = typeof req.query.format === 'string' ? req.query.format.trim().toLowerCase() : '';
    if (format && format !== 'csv' && format !== 'json') {
      throw new AppError("format must be 'csv' or 'json'", 400);
    }

    const { whereClause, params } = buildStaffSalesWhere({
      staffId,
      customerId,
      fromDate,
      toDate,
      status,
    });

    if (format === 'csv') {
      const [exportRows] = await pool.query(buildStaffSalesExportSql(whereClause), params);
      const headers = [
        'Invoice No',
        'Invoice Date',
        'Status',
        'Staff Name',
        'Customer Name',
        'Product Name',
        'Quantity',
        'Line Total',
        'Grand Total',
      ];
      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...exportRows.map((row) =>
          [
            row.invoice_no,
            String(row.invoice_date).slice(0, 10),
            row.status,
            row.staff_full_name,
            row.customer_name,
            row.product_name,
            row.quantity,
            Number(row.line_total).toFixed(2),
            Number(row.grand_total).toFixed(2),
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="staff-sales-log.csv"');
      return res.status(200).send(csvLines.join('\r\n'));
    }

    const rawPage = req.query.page !== undefined && req.query.page !== '' ? Number(req.query.page) : 1;
    const rawLimit =
      req.query.limit !== undefined && req.query.limit !== '' ? Number(req.query.limit) : 10;

    if (!Number.isInteger(rawPage) || rawPage < 1) {
      throw new AppError('page must be a positive whole number', 400);
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
      throw new AppError('limit must be a whole number between 1 and 100', 400);
    }

    const page = rawPage;
    const limit = rawLimit;
    const offset = (page - 1) * limit;

    const [[countRows], [idRows]] = await Promise.all([
      pool.query(buildStaffSalesCountSql(whereClause), params),
      pool.query(buildStaffSalesInvoiceIdsSql(whereClause), [...params, limit, offset]),
    ]);

    const totalInvoices = Number(countRows[0]?.total || 0);
    const totalPages = Math.max(1, Math.ceil(totalInvoices / limit));

    if (idRows.length === 0) {
      return sendSuccess(
        res,
        {
          sales: [],
          pagination: { page, limit, total: totalInvoices, total_pages: totalPages },
        },
        'Staff sales log fetched successfully',
      );
    }

    const invoiceIds = idRows.map((r) => r.invoice_id);
    const placeholders = invoiceIds.map(() => '?').join(', ');
    const [itemRows] = await pool.query(
      buildStaffSalesItemsByInvoiceIdsSql(placeholders),
      invoiceIds,
    );

    const groupedMap = new Map();
    for (const row of itemRows) {
      if (!groupedMap.has(row.invoice_id)) {
        groupedMap.set(row.invoice_id, {
          invoice_id: row.invoice_id,
          invoice_no: row.invoice_no,
          invoice_date: row.invoice_date,
          status: row.status,
          user_id: row.user_id,
          staff_full_name: row.staff_full_name,
          customer_id: row.customer_id,
          customer_name: row.customer_name,
          grand_total: Number(row.grand_total),
          items: [],
        });
      }
      groupedMap.get(row.invoice_id).items.push({
        product_name: row.product_name,
        quantity: Number(row.quantity),
        line_total: Number(row.line_total),
      });
    }

    return sendSuccess(
      res,
      {
        sales: Array.from(groupedMap.values()),
        pagination: { page, limit, total: totalInvoices, total_pages: totalPages },
      },
      'Staff sales log fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/staff/performance
 * Sales per cashier for a selected period: today, week, month, or custom range (?from=&to=).
 */
const getStaffPerformance = async (req, res, next) => {
  try {
    const rawPeriod =
      typeof req.query.period === 'string' && req.query.period.trim()
        ? req.query.period.trim().toLowerCase()
        : 'month';

    if (!['today', 'week', 'month', 'custom'].includes(rawPeriod)) {
      throw new AppError("period must be one of 'today', 'week', 'month', or 'custom'", 400);
    }

    const today = todayIST();
    let fromDate = null;
    let toDate = null;

    if (rawPeriod === 'today') {
      fromDate = today;
      toDate = today;
    } else if (rawPeriod === 'week') {
      fromDate = shiftDateString(today, -6);
      toDate = today;
    } else if (rawPeriod === 'month') {
      fromDate = `${today.slice(0, 7)}-01`;
      toDate = today;
    } else {
      fromDate = validateDateString(req.query.from, 'from', false);
      toDate = validateDateString(req.query.to, 'to', false);
      if (fromDate && toDate && fromDate > toDate) {
        throw new AppError('from date cannot be later than to date', 400);
      }
    }

    const params = [];
    if (fromDate) params.push(fromDate);
    if (toDate) params.push(toDate);

    const sql = buildStaffPerformanceSql({
      hasFromDate: Boolean(fromDate),
      hasToDate: Boolean(toDate),
    });

    const [rows] = await pool.query(sql, params);
    return sendSuccess(
      res,
      {
        period: rawPeriod,
        from: fromDate,
        to: toDate,
        performance: rows.map((r) => ({
          ...r,
          total_invoices: Number(r.total_invoices),
          total_sales: Number(r.total_sales),
        })),
      },
      'Staff performance fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  listStaff,
  createStaff,
  updateStaff,
  updateStaffStatus,
  resetStaffPassword,
  getStaffById,
  getStaffSalesLog,
  getStaffPerformance,
};
