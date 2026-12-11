const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  requireString,
  optionalString,
  validateOptionalGstin,
  validateOptionalEmail,
  validatePhone,
  validatePincode,
  validateStateCode,
} = require('../utils/validators');

const parseCustomerPayload = (body = {}) => {
  const name = requireString(body.name, 'Customer name', 150);
  const company_name = optionalString(body.company_name, 150);
  const gstin = validateOptionalGstin(body.gstin);
  const email = validateOptionalEmail(body.email);
  const phone = validatePhone(body.phone);
  const address = requireString(body.address, 'Address', 255);
  const city = requireString(body.city, 'City', 100);
  const state = requireString(body.state, 'State', 100);
  const state_code = validateStateCode(body.state_code);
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

    let sql = `
      SELECT c.*,
             (SELECT COUNT(*) FROM invoices i WHERE i.customer_id = c.id) AS invoice_count
        FROM customers c
    `;
    const params = [];

    if (search) {
      const like = `%${search}%`;
      sql += `
       WHERE c.name LIKE ?
          OR c.company_name LIKE ?
          OR c.gstin LIKE ?
          OR c.phone LIKE ?
          OR c.city LIKE ?
      `;
      params.push(like, like, like, like, like);
    }

    sql += ' ORDER BY c.id DESC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, { customers: rows }, 'Customers fetched successfully');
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
  try {
    const data = parseCustomerPayload(req.body);

    const [result] = await pool.query(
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

    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);

    return sendSuccess(res, { customer: rows[0] }, 'Customer created successfully', 201);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A customer with this GSTIN already exists', 409));
    }
    return next(err);
  }
};

/**
 * PUT /api/customers/:id
 */
const updateCustomer = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid customer ID', 400);
    }

    const [existing] = await pool.query('SELECT id FROM customers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Customer not found', 404);
    }

    const data = parseCustomerPayload(req.body);

    await pool.query(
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

    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ? LIMIT 1', [id]);
    return sendSuccess(res, { customer: rows[0] }, 'Customer updated successfully');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A customer with this GSTIN already exists', 409));
    }
    return next(err);
  }
};

/**
 * DELETE /api/customers/:id
 * Blocks deletion if the customer is referenced in any invoice.
 */
const deleteCustomer = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid customer ID', 400);
    }

    const [existing] = await pool.query('SELECT id, name FROM customers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Customer not found', 404);
    }

    const [invoiceRefs] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?',
      [id],
    );

    if (invoiceRefs[0].cnt > 0) {
      throw new AppError(
        `Cannot delete customer "${existing[0].name}" because they are used in ${invoiceRefs[0].cnt} existing invoice(s).`,
        409,
      );
    }

    await pool.query('DELETE FROM customers WHERE id = ?', [id]);
    return sendSuccess(res, null, 'Customer deleted successfully');
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  listCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
};
