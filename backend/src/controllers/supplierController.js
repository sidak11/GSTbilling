const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  requireString,
  validateOptionalGstin,
  validateGstinStateMatch,
  validateOptionalEmail,
  validatePhone,
  validatePincode,
  validateStateCode,
} = require('../utils/validators');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const parseSupplierPayload = (body = {}) => {
  const name = requireString(body.name, 'Supplier name', 150);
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
    gstin,
    phone,
    email,
    address,
    city,
    state,
    state_code,
    pincode,
  };
};

/**
 * GET /api/suppliers
 */
const listSuppliers = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 's.id',
        name: 's.name',
        city: 's.city',
        state_code: 's.state_code',
        created_at: 's.created_at',
      },
      defaultSortKey: 'id',
      defaultOrder: 'DESC',
      tiebreakerExpr: 's.id',
    });

    const conditions = [];
    const params = [];

    if (search) {
      const like = `%${search}%`;
      conditions.push('(s.name LIKE ? OR s.gstin LIKE ? OR s.phone LIKE ? OR s.city LIKE ?)');
      params.push(like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `SELECT COUNT(*) AS total FROM suppliers s ${whereClause}`;
    const dataSql = `
      SELECT s.*,
             (SELECT COUNT(*) FROM purchases p WHERE p.supplier_id = s.id) AS purchase_count
        FROM suppliers s
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { suppliers: rows, pagination }, 'Suppliers fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/suppliers/:id
 */
const getSupplierById = async (req, res, next) => {
  try {
    const id = validatePositiveId(req.params.id, 'supplier ID');
    const [rows] = await pool.query('SELECT * FROM suppliers WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      throw new AppError('Supplier not found', 404);
    }
    return sendSuccess(res, { supplier: rows[0] }, 'Supplier fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/suppliers
 */
const createSupplier = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const data = parseSupplierPayload(req.body);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [result] = await conn.query(
      `INSERT INTO suppliers
        (name, gstin, phone, email, address, city, state, state_code, pincode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.gstin,
        data.phone,
        data.email,
        data.address,
        data.city,
        data.state,
        data.state_code,
        data.pincode,
      ],
    );

    await conn.commit();

    const [rows] = await pool.query('SELECT * FROM suppliers WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    return sendSuccess(res, { supplier: rows[0] }, 'Supplier created successfully', 201);
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A supplier with this GSTIN already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PUT /api/suppliers/:id
 */
const updateSupplier = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = validatePositiveId(req.params.id, 'supplier ID');

    const [existing] = await conn.query('SELECT id FROM suppliers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Supplier not found', 404);
    }

    const data = parseSupplierPayload(req.body);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    await conn.query(
      `UPDATE suppliers
          SET name = ?,
              gstin = ?,
              phone = ?,
              email = ?,
              address = ?,
              city = ?,
              state = ?,
              state_code = ?,
              pincode = ?
        WHERE id = ?`,
      [
        data.name,
        data.gstin,
        data.phone,
        data.email,
        data.address,
        data.city,
        data.state,
        data.state_code,
        data.pincode,
        id,
      ],
    );

    await conn.commit();

    const [rows] = await pool.query('SELECT * FROM suppliers WHERE id = ? LIMIT 1', [id]);
    return sendSuccess(res, { supplier: rows[0] }, 'Supplier updated successfully');
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A supplier with this GSTIN already exists', 409));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * DELETE /api/suppliers/:id (admin only)
 */
const deleteSupplier = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = validatePositiveId(req.params.id, 'supplier ID');

    const [existing] = await conn.query('SELECT id, name FROM suppliers WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Supplier not found', 404);
    }

    const [purchaseRefs] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM purchases WHERE supplier_id = ?',
      [id],
    );
    if (purchaseRefs[0].cnt > 0) {
      throw new AppError(
        `Cannot delete supplier "${existing[0].name}" because they are used in ${purchaseRefs[0].cnt} purchase(s).`,
        409,
      );
    }

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);
    await conn.query('DELETE FROM suppliers WHERE id = ?', [id]);
    await conn.commit();

    return sendSuccess(res, null, 'Supplier deleted successfully');
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

module.exports = {
  listSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  deleteSupplier,
};
