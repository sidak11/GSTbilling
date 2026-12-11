const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validatePositiveId, validateNonNegativeNumber } = require('../utils/validators');

/**
 * GET /api/inventory
 * Returns stock list, low-stock alerts (from v_low_stock), and recent stock movements.
 */
const getInventoryOverview = async (req, res, next) => {
  try {
    const [products] = await pool.query(`
      SELECT p.id,
             p.sku,
             p.name,
             p.hsn_code,
             p.unit,
             p.purchase_price,
             p.selling_price,
             p.gst_rate,
             p.stock_qty,
             p.reorder_level,
             p.is_active,
             c.name AS category_name,
             (p.stock_qty <= p.reorder_level) AS is_low_stock
        FROM products p
        INNER JOIN categories c ON c.id = p.category_id
       ORDER BY p.stock_qty ASC, p.name ASC
    `);

    const [lowStock] = await pool.query(
      'SELECT * FROM v_low_stock ORDER BY shortage_qty DESC, product_name ASC',
    );

    const [movements] = await pool.query(`
      SELECT sm.*,
             p.sku,
             p.name AS product_name,
             p.unit
        FROM stock_movements sm
        INNER JOIN products p ON p.id = sm.product_id
       ORDER BY sm.created_at DESC, sm.id DESC
       LIMIT 100
    `);

    return sendSuccess(
      res,
      { products, low_stock: lowStock, movements },
      'Inventory overview fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/inventory/low-stock
 */
const listLowStock = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM v_low_stock ORDER BY shortage_qty DESC, product_name ASC',
    );
    return sendSuccess(res, { low_stock: rows }, 'Low-stock alerts fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/inventory/movements
 */
const listStockMovements = async (req, res, next) => {
  try {
    const rawPid = req.query.product_id;
    const productId =
      rawPid !== undefined && rawPid !== '' ? validatePositiveId(rawPid, 'product_id') : null;
    const movementType =
      typeof req.query.movement_type === 'string'
        ? req.query.movement_type.trim().toUpperCase()
        : '';

    const conditions = [];
    const params = [];

    if (productId) {
      conditions.push('sm.product_id = ?');
      params.push(productId);
    }

    if (movementType) {
      const allowedTypes = ['OPENING', 'PURCHASE', 'SALE', 'RETURN', 'ADJUSTMENT'];
      if (!allowedTypes.includes(movementType)) {
        throw new AppError('Invalid movement_type filter', 400);
      }
      conditions.push('sm.movement_type = ?');
      params.push(movementType);
    }

    let sql = `
      SELECT sm.*,
             p.sku,
             p.name AS product_name,
             p.unit
        FROM stock_movements sm
        INNER JOIN products p ON p.id = sm.product_id
    `;
    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }
    sql += ' ORDER BY sm.created_at DESC, sm.id DESC LIMIT 200';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, { movements: rows }, 'Stock movement history fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/inventory/purchase
 * Record a stock purchase: increases products.stock_qty and inserts into stock_movements with movement_type = 'PURCHASE'.
 */
const recordStockPurchase = async (req, res, next) => {
  const productId = Number(req.body?.product_id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return next(new AppError('Valid product_id is required', 400));
  }

  const quantity = Number(req.body?.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return next(new AppError('Purchase quantity must be a positive whole number', 400));
  }

  let unitCost = null;
  if (req.body?.unit_cost !== undefined && req.body?.unit_cost !== null && req.body?.unit_cost !== '') {
    try {
      unitCost = validateNonNegativeNumber(req.body.unit_cost, 'Unit cost');
    } catch (err) {
      return next(err);
    }
  }

  const notes =
    typeof req.body?.notes === 'string' && req.body.notes.trim()
      ? req.body.notes.trim().slice(0, 255)
      : 'Stock purchase';

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [prodRows] = await conn.query(
      'SELECT id, sku, name, stock_qty, purchase_price FROM products WHERE id = ? FOR UPDATE',
      [productId],
    );
    if (prodRows.length === 0) {
      throw new AppError('Selected product does not exist', 404);
    }

    if (unitCost !== null) {
      await conn.query(
        'UPDATE products SET stock_qty = stock_qty + ?, purchase_price = ? WHERE id = ?',
        [quantity, unitCost, productId],
      );
    } else {
      await conn.query('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?', [
        quantity,
        productId,
      ]);
    }

    const [moveResult] = await conn.query(
      `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_type, reference_id, notes)
       VALUES (?, ?, 'PURCHASE', 'PURCHASE', NULL, ?)`,
      [productId, quantity, notes],
    );

    await conn.commit();

    const [updatedProdRows] = await pool.query(
      `SELECT p.*, c.name AS category_name
         FROM products p
         INNER JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
        LIMIT 1`,
      [productId],
    );

    const [movementRows] = await pool.query(
      `SELECT sm.*, p.sku, p.name AS product_name, p.unit
         FROM stock_movements sm
         INNER JOIN products p ON p.id = sm.product_id
        WHERE sm.id = ?
        LIMIT 1`,
      [moveResult.insertId],
    );

    return sendSuccess(
      res,
      {
        product: updatedProdRows[0],
        movement: movementRows[0],
      },
      `Added ${quantity} unit(s) to "${prodRows[0].name}"`,
      201,
    );
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
};

module.exports = {
  getInventoryOverview,
  listLowStock,
  listStockMovements,
  recordStockPurchase,
};
