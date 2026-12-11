const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  requireString,
  optionalString,
  validateHsnCode,
  validateGstRate,
  validateNonNegativeNumber,
  validateNonNegativeInteger,
} = require('../utils/validators');

const PRODUCT_SELECT = `
  SELECT p.*,
         c.name AS category_name,
         (p.stock_qty <= p.reorder_level) AS is_low_stock,
         (SELECT COUNT(*) FROM invoice_items ii WHERE ii.product_id = p.id) AS invoice_item_count
    FROM products p
    INNER JOIN categories c ON c.id = p.category_id
`;

const parseProductPayload = async (body = {}) => {
  const categoryId = Number(body.category_id);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new AppError('Valid category_id is required', 400);
  }

  const [catRows] = await pool.query('SELECT id FROM categories WHERE id = ? LIMIT 1', [categoryId]);
  if (catRows.length === 0) {
    throw new AppError('Selected category does not exist', 400);
  }

  const sku = requireString(body.sku, 'SKU', 50).toUpperCase();
  const name = requireString(body.name, 'Product name', 150);
  const description = optionalString(body.description, 2000);
  const hsn_code = validateHsnCode(body.hsn_code);
  const unit = requireString(body.unit || 'PCS', 'Unit', 20).toUpperCase();
  const purchase_price = validateNonNegativeNumber(body.purchase_price, 'Purchase price', 0);
  const selling_price = validateNonNegativeNumber(body.selling_price, 'Selling price');
  const gst_rate = validateGstRate(body.gst_rate);
  const stock_qty = validateNonNegativeInteger(body.stock_qty, 'Stock quantity', 0);
  const reorder_level = validateNonNegativeInteger(body.reorder_level, 'Reorder level', 10);
  const is_active = body.is_active === undefined ? 1 : body.is_active ? 1 : 0;

  return {
    category_id: categoryId,
    sku,
    name,
    description,
    hsn_code,
    unit,
    purchase_price,
    selling_price,
    gst_rate,
    stock_qty,
    reorder_level,
    is_active,
  };
};

/**
 * GET /api/products
 * Returns products joined with category_name; supports search by name or HSN code (plus SKU).
 */
const listProducts = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const rawCat = req.query.category_id;
    const categoryId = rawCat !== undefined && rawCat !== '' ? validatePositiveId(rawCat, 'category_id') : null;
    const lowStockOnly = req.query.low_stock === 'true' || req.query.low_stock === '1';

    const conditions = [];
    const params = [];

    if (search) {
      const like = `%${search}%`;
      conditions.push('(p.name LIKE ? OR p.hsn_code LIKE ? OR p.sku LIKE ?)');
      params.push(like, like, like);
    }

    if (categoryId) {
      conditions.push('p.category_id = ?');
      params.push(categoryId);
    }

    if (lowStockOnly) {
      conditions.push('p.stock_qty <= p.reorder_level');
    }

    let sql = PRODUCT_SELECT;
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ' ORDER BY p.id DESC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, { products: rows }, 'Products fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/products/:id
 */
const getProductById = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid product ID', 400);
    }

    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ? LIMIT 1`, [id]);
    if (rows.length === 0) {
      throw new AppError('Product not found', 404);
    }

    return sendSuccess(res, { product: rows[0] }, 'Product fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/products
 */
const createProduct = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const data = await parseProductPayload(req.body);

    await conn.beginTransaction();

    const [result] = await conn.query(
      `INSERT INTO products
        (category_id, sku, name, description, hsn_code, unit, purchase_price, selling_price, gst_rate, stock_qty, reorder_level, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.category_id,
        data.sku,
        data.name,
        data.description,
        data.hsn_code,
        data.unit,
        data.purchase_price,
        data.selling_price,
        data.gst_rate,
        data.stock_qty,
        data.reorder_level,
        data.is_active,
      ],
    );

    if (data.stock_qty > 0) {
      await conn.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
         VALUES (?, ?, 'OPENING', 'PRODUCT', ?, 'Initial stock on product creation')`,
        [result.insertId, data.stock_qty, result.insertId],
      );
    }

    await conn.commit();

    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ? LIMIT 1`, [result.insertId]);
    return sendSuccess(res, { product: rows[0] }, 'Product created successfully', 201);
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A product with this SKU already exists', 409));
    }
    return next(err);
  } finally {
    conn.release();
  }
};

/**
 * PUT /api/products/:id
 */
const updateProduct = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid product ID', 400);
    }

    const [existingRows] = await conn.query(
      'SELECT id, stock_qty FROM products WHERE id = ? LIMIT 1',
      [id],
    );
    if (existingRows.length === 0) {
      throw new AppError('Product not found', 404);
    }

    const data = await parseProductPayload(req.body);
    const stockDelta = data.stock_qty - existingRows[0].stock_qty;

    await conn.beginTransaction();

    await conn.query(
      `UPDATE products
          SET category_id = ?,
              sku = ?,
              name = ?,
              description = ?,
              hsn_code = ?,
              unit = ?,
              purchase_price = ?,
              selling_price = ?,
              gst_rate = ?,
              stock_qty = ?,
              reorder_level = ?,
              is_active = ?
        WHERE id = ?`,
      [
        data.category_id,
        data.sku,
        data.name,
        data.description,
        data.hsn_code,
        data.unit,
        data.purchase_price,
        data.selling_price,
        data.gst_rate,
        data.stock_qty,
        data.reorder_level,
        data.is_active,
        id,
      ],
    );

    if (stockDelta !== 0) {
      await conn.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
         VALUES (?, ?, 'ADJUSTMENT', 'PRODUCT', ?, 'Manual stock update via product edit')`,
        [id, stockDelta, id],
      );
    }

    await conn.commit();

    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ? LIMIT 1`, [id]);
    return sendSuccess(res, { product: rows[0] }, 'Product updated successfully');
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError('A product with this SKU already exists', 409));
    }
    return next(err);
  } finally {
    conn.release();
  }
};

/**
 * DELETE /api/products/:id
 * Blocks deletion if the product is used in any invoice_items row.
 */
const deleteProduct = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError('Invalid product ID', 400);
    }

    const [existing] = await conn.query('SELECT id, name FROM products WHERE id = ? LIMIT 1', [id]);
    if (existing.length === 0) {
      throw new AppError('Product not found', 404);
    }

    const [itemRefs] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM invoice_items WHERE product_id = ?',
      [id],
    );

    if (itemRefs[0].cnt > 0) {
      throw new AppError(
        `Cannot delete product "${existing[0].name}" because it is used in ${itemRefs[0].cnt} invoice item(s).`,
        409,
      );
    }

    await conn.beginTransaction();
    await conn.query('DELETE FROM stock_movements WHERE product_id = ?', [id]);
    await conn.query('DELETE FROM products WHERE id = ?', [id]);
    await conn.commit();

    return sendSuccess(res, null, 'Product deleted successfully');
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
};

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
