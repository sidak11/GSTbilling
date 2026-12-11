const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  validateNonNegativeNumber,
  validateGstRate,
  validateDateString,
  optionalString,
} = require('../utils/validators');
const { todayIST, getIndianFinancialYear } = require('../utils/dateUtils');
const { round2 } = require('../utils/money');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const ALLOWED_PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];

/**
 * Shared transactional helper to create a purchase + purchase_items (used by POST /api/purchases
 * and the legacy POST /api/inventory/purchase route).
 */
const createPurchaseInTransaction = async (
  conn,
  { supplierId, userId, purchaseDate, supplierInvoiceNo = null, notes = null, items },
) => {
  const [businessRows] = await conn.query(
    'SELECT state_code FROM business_settings ORDER BY id ASC LIMIT 1',
  );
  if (businessRows.length === 0) {
    throw new AppError('Business settings are not configured', 500);
  }
  const businessStateCode = String(businessRows[0].state_code);

  const [supplierRows] = await conn.query(
    'SELECT id, name, state_code FROM suppliers WHERE id = ? LIMIT 1',
    [supplierId],
  );
  if (supplierRows.length === 0) {
    throw new AppError('Selected supplier does not exist', 404);
  }
  const supplier = supplierRows[0];

  const isInterstate = businessStateCode !== String(supplier.state_code);
  const supplyType = isInterstate ? 'INTER_STATE' : 'INTRA_STATE';

  // Sort items by product_id ascending for consistent lock order
  const sortedItems = [...items].sort((a, b) => a.product_id - b.product_id);

  const computedItems = [];
  let subtotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const item of sortedItems) {
    const [prodRows] = await conn.query(
      'SELECT id, name, purchase_price, gst_rate FROM products WHERE id = ? FOR UPDATE',
      [item.product_id],
    );
    if (prodRows.length === 0) {
      throw new AppError(`Product ID ${item.product_id} does not exist`, 404);
    }
    const product = prodRows[0];

    const unitCost =
      item.unit_cost !== undefined && item.unit_cost !== null
        ? round2(item.unit_cost)
        : round2(product.purchase_price);
    const gstRate =
      item.gst_rate !== undefined && item.gst_rate !== null
        ? validateGstRate(item.gst_rate)
        : round2(product.gst_rate);

    const taxableAmount = round2(unitCost * item.quantity);
    const cgst = isInterstate ? 0 : round2((taxableAmount * gstRate) / 200);
    const sgst = isInterstate ? 0 : round2((taxableAmount * gstRate) / 200);
    const igst = isInterstate ? round2((taxableAmount * gstRate) / 100) : 0;
    const lineTotal = round2(taxableAmount + cgst + sgst + igst);

    subtotal = round2(subtotal + taxableAmount);
    cgstTotal = round2(cgstTotal + cgst);
    sgstTotal = round2(sgstTotal + sgst);
    igstTotal = round2(igstTotal + igst);

    computedItems.push({
      product_id: product.id,
      product_name: product.name,
      quantity: item.quantity,
      unit_cost: unitCost,
      gst_rate: gstRate,
      taxable_amount: taxableAmount,
      cgst_amount: cgst,
      sgst_amount: sgst,
      igst_amount: igst,
      line_total: lineTotal,
    });
  }

  const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
  const grandTotal = round2(subtotal + totalTax);

  // Concurrency-safe PUR/<FY>/<seq>
  const fy = getIndianFinancialYear(purchaseDate);
  const [seqResult] = await conn.query(
    `INSERT INTO invoice_sequences (prefix, fy, last_no)
     VALUES ('PUR', ?, LAST_INSERT_ID(1))
     ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`,
    [fy],
  );
  const nextSeq = Number(seqResult.insertId);
  const purchaseNumber = `PUR/${fy}/${String(nextSeq).padStart(4, '0')}`;

  const [purchaseResult] = await conn.query(
    `INSERT INTO purchases
      (purchase_number, supplier_id, created_by, purchase_date, supplier_invoice_no, supply_type, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      purchaseNumber,
      supplier.id,
      userId,
      purchaseDate,
      supplierInvoiceNo,
      supplyType,
      notes,
    ],
  );

  const purchaseId = purchaseResult.insertId;

  for (const line of computedItems) {
    await conn.query(
      `INSERT INTO purchase_items
        (purchase_id, product_id, quantity, unit_cost, gst_rate, taxable_amount, cgst_amount, sgst_amount, igst_amount, line_total)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        purchaseId,
        line.product_id,
        line.quantity,
        line.unit_cost,
        line.gst_rate,
        line.taxable_amount,
        line.cgst_amount,
        line.sgst_amount,
        line.igst_amount,
        line.line_total,
      ],
    );
  }

  await conn.query(
    `UPDATE purchases
        SET subtotal = ?,
            cgst_amount = ?,
            sgst_amount = ?,
            igst_amount = ?,
            total_tax = ?,
            total_amount = ?
      WHERE id = ?`,
    [subtotal, cgstTotal, sgstTotal, igstTotal, totalTax, grandTotal, purchaseId],
  );

  return { purchaseId, purchaseNumber, supplyType, isInterstate };
};

const fetchPurchaseDetailById = async (rawId) => {
  const id = validatePositiveId(rawId, 'purchase ID');

  const [purchaseRows] = await pool.query(
    `SELECT p.*,
            (p.supply_type = 'INTER_STATE') AS is_interstate,
            GREATEST(0.00, ROUND(p.total_amount - p.paid_amount, 2)) AS balance_due,
            s.name AS supplier_name,
            s.gstin AS supplier_gstin,
            s.phone AS supplier_phone,
            s.email AS supplier_email,
            s.address AS supplier_address,
            s.city AS supplier_city,
            s.state AS supplier_state,
            s.state_code AS supplier_state_code,
            s.pincode AS supplier_pincode,
            u.full_name AS created_by_name
       FROM purchases p
       INNER JOIN suppliers s ON s.id = p.supplier_id
       INNER JOIN users u ON u.id = p.created_by
      WHERE p.id = ?
      LIMIT 1`,
    [id],
  );

  if (purchaseRows.length === 0) {
    throw new AppError('Purchase not found', 404);
  }

  const [items] = await pool.query(
    `SELECT pi.*,
            pr.sku,
            pr.name AS product_name,
            pr.hsn_code,
            pr.unit
       FROM purchase_items pi
       INNER JOIN products pr ON pr.id = pi.product_id
      WHERE pi.purchase_id = ?
      ORDER BY pi.id ASC`,
    [id],
  );

  const [payments] = await pool.query(
    `SELECT sp.*, u.full_name AS recorded_by_name
       FROM supplier_payments sp
       INNER JOIN users u ON u.id = sp.recorded_by
      WHERE sp.purchase_id = ?
      ORDER BY sp.payment_date DESC, sp.id DESC`,
    [id],
  );

  const [businessRows] = await pool.query(
    'SELECT business_name, gstin, address, city, state, state_code, pincode, phone, email FROM business_settings ORDER BY id ASC LIMIT 1',
  );

  return {
    purchase: purchaseRows[0],
    items,
    payments,
    business: businessRows[0] || null,
  };
};

/**
 * GET /api/purchases
 */
const listPurchases = async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const fromDate = validateDateString(req.query.from_date, 'from_date', false);
    const toDate = validateDateString(req.query.to_date, 'to_date', false);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const rawSupplierId = req.query.supplier_id;
    const supplierId =
      rawSupplierId !== undefined && rawSupplierId !== ''
        ? validatePositiveId(rawSupplierId, 'supplier_id')
        : null;

    const conditions = [];
    const params = [];

    if (status) {
      if (!['UNPAID', 'PARTIAL', 'PAID'].includes(status)) {
        throw new AppError('Invalid purchase status filter', 400);
      }
      conditions.push('p.status = ?');
      params.push(status);
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new AppError('from_date cannot be later than to_date', 400);
    }
    if (fromDate) {
      conditions.push('p.purchase_date >= ?');
      params.push(fromDate);
    }
    if (toDate) {
      conditions.push('p.purchase_date <= ?');
      params.push(toDate);
    }
    if (supplierId) {
      conditions.push('p.supplier_id = ?');
      params.push(supplierId);
    }
    if (search) {
      const like = `%${search}%`;
      conditions.push('(p.purchase_number LIKE ? OR p.supplier_invoice_no LIKE ? OR s.name LIKE ?)');
      params.push(like, like, like);
    }

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'p.id',
        purchase_date: 'p.purchase_date',
        purchase_number: 'p.purchase_number',
        total_amount: 'p.total_amount',
        status: 'p.status',
        supplier_name: 's.name',
      },
      defaultSortKey: 'purchase_date',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'p.id',
    });

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(*) AS total
        FROM purchases p
        INNER JOIN suppliers s ON s.id = p.supplier_id
        ${whereClause}
    `;
    const dataSql = `
      SELECT p.*,
             (p.supply_type = 'INTER_STATE') AS is_interstate,
             GREATEST(0.00, ROUND(p.total_amount - p.paid_amount, 2)) AS balance_due,
             s.name AS supplier_name,
             s.gstin AS supplier_gstin,
             s.state AS supplier_state,
             s.state_code AS supplier_state_code,
             u.full_name AS created_by_name,
             (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
        FROM purchases p
        INNER JOIN suppliers s ON s.id = p.supplier_id
        INNER JOIN users u ON u.id = p.created_by
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { purchases: rows, pagination }, 'Purchases fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/purchases/:id
 */
const getPurchaseById = async (req, res, next) => {
  try {
    const detail = await fetchPurchaseDetailById(req.params.id);
    return sendSuccess(res, detail, 'Purchase details fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/purchases
 */
const createPurchase = async (req, res, next) => {
  let supplierId;
  let purchaseDate;
  let supplierInvoiceNo;
  let notes;
  const validatedItems = [];

  try {
    supplierId = validatePositiveId(req.body?.supplier_id, 'supplier_id');
    purchaseDate = validateDateString(req.body?.purchase_date, 'purchase_date', false) || todayIST();
    supplierInvoiceNo = optionalString(req.body?.supplier_invoice_no, 50);
    notes = optionalString(req.body?.notes, 500);

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      throw new AppError('At least one purchase item is required', 400);
    }

    for (let idx = 0; idx < rawItems.length; idx += 1) {
      const item = rawItems[idx] || {};
      const productId = validatePositiveId(item.product_id, `item #${idx + 1} product_id`);
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new AppError(`Item #${idx + 1}: quantity must be a positive whole number`, 400);
      }
      const unitCost = validateNonNegativeNumber(item.unit_cost, `Item #${idx + 1} unit cost`);
      const gstRate = validateGstRate(item.gst_rate);
      validatedItems.push({
        product_id: productId,
        quantity,
        unit_cost: unitCost,
        gst_rate: gstRate,
      });
    }
  } catch (validationErr) {
    return next(validationErr);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const { purchaseId, purchaseNumber } = await createPurchaseInTransaction(conn, {
      supplierId,
      userId: req.user.user_id,
      purchaseDate,
      supplierInvoiceNo,
      notes,
      items: validatedItems,
    });

    await conn.commit();

    const detail = await fetchPurchaseDetailById(purchaseId);
    return sendSuccess(res, detail, `Purchase ${purchaseNumber} created successfully`, 201);
  } catch (err) {
    await conn.rollback();
    if (err.errno === 1644 || err.sqlState === '45000') {
      return next(new AppError(err.sqlMessage || err.message, 400));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * POST /api/purchases/:id/payments
 */
const recordSupplierPayment = async (req, res, next) => {
  let purchaseId;
  let amount;
  let paymentDate;
  let paymentMethod;
  let referenceNumber;
  let notes;

  try {
    purchaseId = validatePositiveId(req.params.id, 'purchase ID');
    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AppError('Payment amount must be greater than zero', 400);
    }
    amount = round2(rawAmount);

    const rawMethod = req.body?.payment_method ?? req.body?.mode ?? 'BANK_TRANSFER';
    paymentMethod = String(rawMethod).trim().toUpperCase();
    if (!ALLOWED_PAYMENT_MODES.includes(paymentMethod)) {
      throw new AppError(
        `Payment method must be one of: ${ALLOWED_PAYMENT_MODES.join(', ')}`,
        400,
      );
    }

    paymentDate =
      validateDateString(req.body?.payment_date ?? req.body?.paid_on, 'payment_date', false) ||
      todayIST();
    referenceNumber = optionalString(req.body?.reference_number, 100);
    notes = optionalString(req.body?.notes, 255);
  } catch (validationErr) {
    return next(validationErr);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [pRows] = await conn.query(
      'SELECT id, purchase_number, total_amount, paid_amount FROM purchases WHERE id = ? FOR UPDATE',
      [purchaseId],
    );
    if (pRows.length === 0) {
      throw new AppError('Purchase not found', 404);
    }

    const purchase = pRows[0];
    const remaining = round2(Math.max(0, Number(purchase.total_amount) - Number(purchase.paid_amount)));
    if (remaining <= 0) {
      throw new AppError('Purchase is already fully paid', 400);
    }
    if (amount > remaining) {
      throw new AppError(
        `Payment amount (₹${amount.toFixed(2)}) exceeds remaining purchase balance (₹${remaining.toFixed(2)})`,
        400,
      );
    }

    await conn.query(
      `INSERT INTO supplier_payments
        (purchase_id, amount, payment_date, payment_method, reference_number, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [purchaseId, amount, paymentDate, paymentMethod, referenceNumber, notes, req.user.user_id],
    );

    await conn.commit();

    const detail = await fetchPurchaseDetailById(purchaseId);
    return sendSuccess(
      res,
      detail,
      `Supplier payment of ₹${amount.toFixed(2)} recorded successfully`,
      201,
    );
  } catch (err) {
    await conn.rollback();
    if (err.errno === 1644 || err.sqlState === '45000') {
      return next(new AppError(err.sqlMessage || err.message, 400));
    }
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

module.exports = {
  createPurchaseInTransaction,
  listPurchases,
  getPurchaseById,
  createPurchase,
  recordSupplierPayment,
};
