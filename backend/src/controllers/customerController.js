const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  requireString,
  optionalString,
  validateOptionalGstin,
  validateGstinStateMatch,
  validateOptionalEmail,
  validatePhone,
  validatePincode,
  validateStateCode,
} = require('../utils/validators');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const parseCustomerPayload = (body = {}) => {
  const name = requireString(body.name, 'Customer name', 150);
  const company_name = optionalString(body.company_name, 150);
  const gstin = validateOptionalGstin(body.gstin);
  const email = validateOptionalEmail(body.email);
  const phone = validatePhone(body.phone);
  const address = requireString(body.address, 'Address', 255);
  const city = requireString(body.city, 'City', 100);
  const state = requireString(body.state, 'State', 100);
  const rawStateCode =
    body.state_code === null || body.state_code === undefined
      ? ''
      : String(body.state_code).trim();
  const state_code = validateStateCode(!rawStateCode && gstin ? gstin.slice(0, 2) : rawStateCode);
  validateGstinStateMatch(gstin, state_code);
  const pincode = validatePincode(body.pincode);

  return {
    name,
    company_name,
    gstin,
    email,
    phone,
    address,
    city,
    state,
    state_code,
    pincode,
  };
};

/**
 * GET /api/customers
 */
const listCustomers = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'c.id',
        name: 'c.name',
        company_name: 'c.company_name',
        city: 'c.city',
        state_code: 'c.state_code',
        created_at: 'c.created_at',
      },
      defaultSortKey: 'id',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'c.id',
    });

    const conditions = [];
    const params = [];

    if (search) {
      const like = `%${search}%`;
      conditions.push(
        '(c.name LIKE ? OR c.company_name LIKE ? OR c.gstin LIKE ? OR c.phone LIKE ? OR c.city LIKE ?)',
      );
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `SELECT COUNT(*) AS total FROM customers c ${whereClause}`;
    const dataSql = `
      SELECT c.*,
             (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.id) AS invoice_count
        FROM customers c
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { customers: rows, pagination }, 'Customers fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/customers/:id
 */
const getCustomerById = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid customer ID', 400);
    }

    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      throw new AppError('Customer not found', 404);
    }

    return sendSuccess(res, { customer: rows[0] }, 'Customer fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/customers
 */
const createCustomer = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const data = parseCustomerPayload(req.body);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [result] = await conn.query(
      `INSERT INTO customers
        (name, company_name, gstin, email, phone, address, city, state, state_code, pincode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.company_name,
        data.gstin,
        data.email,
        data.phone,
        data.address,
        data.city,
        data.state,
        data.state_code,
        data.pincode,
      ],
    );

    await conn.commit();

    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);

    return sendSuccess(res, { customer: rows[0] }, 'Customer created successfully', 201);
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A customer with this GSTIN already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PUT /api/customers/:id
 */
const updateCustomer = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid customer ID', 400);
    }

    const [existing] = await conn.query('SELECT id FROM customers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Customer not found', 404);
    }

    const data = parseCustomerPayload(req.body);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    await conn.query(
      `UPDATE customers
          SET name = ?,
              company_name = ?,
              gstin = ?,
              email = ?,
              phone = ?,
              address = ?,
              city = ?,
              state = ?,
              state_code = ?,
              pincode = ?
        WHERE id = ?`,
      [
        data.name,
        data.company_name,
        data.gstin,
        data.email,
        data.phone,
        data.address,
        data.city,
        data.state,
        data.state_code,
        data.pincode,
        id,
      ],
    );

    await conn.commit();

    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ? LIMIT 1', [id]);
    return sendSuccess(res, { customer: rows[0] }, 'Customer updated successfully');
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A customer with this GSTIN already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * DELETE /api/customers/:id
 * Blocks deletion if the customer is referenced in any invoice.
 */
const deleteCustomer = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid customer ID', 400);
    }

    const [existing] = await conn.query('SELECT id, name FROM customers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Customer not found', 404);
    }

    const [invoiceRefs] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?',
      [id],
    );

    if (invoiceRefs[0].cnt > 0) {
      throw new AppError(
        `Cannot delete customer "${existing[0].name}" because they are used in ${invoiceRefs[0].cnt} existing invoice(s).`,
        409,
      );
    }

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);
    await conn.query('DELETE FROM customers WHERE id = ?', [id]);
    await conn.commit();

    return sendSuccess(res, null, 'Customer deleted successfully');
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

module.exports = {
  listCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
};
