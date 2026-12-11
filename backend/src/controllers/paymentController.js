const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validatePositiveId, validateDateString } = require('../utils/validators');
const { todayIST } = require('../utils/dateUtils');
const { round2 } = require('../utils/money');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const ALLOWED_PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];

/**
 * GET /api/payments/outstanding
 * Fetch all UNPAID and PARTIAL invoices with balance_due > 0 from v_outstanding.
 */
const listOutstanding = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM v_outstanding ORDER BY due_date ASC, invoice_date ASC, invoice_id ASC',
    );
    return sendSuccess(res, { outstanding: rows }, 'Outstanding dues fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/payments
 * List recorded payments with invoice and customer context.
 */
const listPayments = async (req, res, next) => {
  try {
    const rawInvId = req.query.invoice_id;
    const invoiceId =
      rawInvId !== undefined && rawInvId !== '' ? validatePositiveId(rawInvId, 'invoice_id') : null;
    const mode =
      typeof (req.query.mode || req.query.payment_method) === 'string'
        ? (req.query.mode || req.query.payment_method).trim().toUpperCase()
        : '';
    const fromDate = validateDateString(req.query.from_date, 'from_date', false);
    const toDate = validateDateString(req.query.to_date, 'to_date', false);

    if (fromDate && toDate && fromDate > toDate) {
      throw new AppError('from_date cannot be later than to_date', 400);
    }

    const conditions = [];
    const params = [];

    if (invoiceId) {
      conditions.push('p.invoice_id = ?');
      params.push(invoiceId);
    }

    if (mode) {
      if (!ALLOWED_PAYMENT_MODES.includes(mode)) {
        throw new AppError('Invalid payment mode filter', 400);
      }
      conditions.push('p.payment_method = ?');
      params.push(mode);
    }

    if (fromDate) {
      conditions.push('p.payment_date >= ?');
      params.push(fromDate);
    }

    if (toDate) {
      conditions.push('p.payment_date <= ?');
      params.push(toDate);
    }

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'p.id',
        payment_date: 'p.payment_date',
        amount: 'p.amount',
        payment_method: 'p.payment_method',
        invoice_number: 'i.invoice_number',
      },
      defaultSortKey: 'payment_date',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'p.id',
    });

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(*) AS total
        FROM payments p
        INNER JOIN invoices i ON i.id = p.invoice_id
        INNER JOIN customers c ON c.id = i.customer_id
        ${whereClause}
    `;
    const dataSql = `
      SELECT p.*,
             p.payment_method AS mode,
             p.payment_date AS paid_on,
             i.invoice_number,
             i.total_amount AS invoice_total,
             i.paid_amount AS invoice_paid,
             i.status AS invoice_status,
             c.name AS customer_name,
             c.company_name AS customer_company,
             u.full_name AS recorded_by_name
        FROM payments p
        INNER JOIN invoices i ON i.id = p.invoice_id
        INNER JOIN customers c ON c.id = i.customer_id
        INNER JOIN users u ON u.id = p.recorded_by
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { payments: rows, pagination }, 'Payments fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/payments/invoice/:invoiceId
 * Return payment history for a single invoice.
 */
const listPaymentsByInvoice = async (req, res, next) => {
  try {
    const invoiceId = Number(req.params.invoiceId);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError('Invalid invoice ID', 400);
    }

    const [invRows] = await pool.query(
      `SELECT i.id AS invoice_id,
              i.invoice_number,
              i.total_amount,
              i.paid_amount,
              COALESCE((SELECT ROUND(SUM(cn.total_amount), 2) FROM credit_notes cn WHERE cn.invoice_id = i.id), 0.00) AS credit_notes_total,
              GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE((SELECT SUM(cn.total_amount) FROM credit_notes cn WHERE cn.invoice_id = i.id), 0.00), 2)) AS balance_due,
              i.status,
              c.name AS customer_name
         FROM invoices i
         INNER JOIN customers c ON c.id = i.customer_id
        WHERE i.id = ?
        LIMIT 1`,
      [invoiceId],
    );

    if (invRows.length === 0) {
      throw new AppError('Invoice not found', 404);
    }

    const [payments] = await pool.query(
      `SELECT p.*,
              p.payment_method AS mode,
              p.payment_date AS paid_on,
              u.full_name AS recorded_by_name
         FROM payments p
         INNER JOIN users u ON u.id = p.recorded_by
        WHERE p.invoice_id = ?
        ORDER BY p.payment_date DESC, p.id DESC`,
      [invoiceId],
    );

    return sendSuccess(
      res,
      { invoice: invRows[0], payments },
      'Invoice payment history fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/payments
 * Record a payment against an outstanding invoice inside a transaction (SELECT ... FOR UPDATE).
 * Invoice status and paid_amount update automatically via DB triggers.
 */
const recordPayment = async (req, res, next) => {
  let invoiceId;
  let amount;
  let mode;
  let paidOn;
  let referenceNumber;
  let notes;

  try {
    invoiceId = Number(req.body?.invoice_id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError('Valid invoice_id is required', 400);
    }

    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AppError('Payment amount must be greater than zero', 400);
    }
    amount = round2(rawAmount);

    const rawMode = req.body?.mode ?? req.body?.payment_method ?? 'UPI';
    mode = String(rawMode).trim().toUpperCase();
    if (!ALLOWED_PAYMENT_MODES.includes(mode)) {
      throw new AppError(
        `Payment mode must be one of: ${ALLOWED_PAYMENT_MODES.join(', ')}`,
        400,
      );
    }

    const rawDate = req.body?.paid_on ?? req.body?.payment_date;
    paidOn = validateDateString(rawDate, 'paid_on', false) || todayIST();

    referenceNumber =
      typeof req.body?.reference_number === 'string' && req.body.reference_number.trim()
        ? req.body.reference_number.trim().slice(0, 100)
        : null;

    notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 255)
        : null;
  } catch (validationErr) {
    return next(validationErr);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    // Lock the invoice row to prevent concurrent overpayment race conditions
    const [invRows] = await conn.query(
      'SELECT id, invoice_number, total_amount, paid_amount, status FROM invoices WHERE id = ? FOR UPDATE',
      [invoiceId],
    );

    if (invRows.length === 0) {
      throw new AppError('Invoice not found', 404);
    }

    const inv = invRows[0];
    if (inv.status === 'CANCELLED') {
      throw new AppError('Cannot record payment for a cancelled invoice', 400);
    }

    const [cnRows] = await conn.query(
      'SELECT COALESCE(ROUND(SUM(total_amount), 2), 0.00) AS credit_notes_total FROM credit_notes WHERE invoice_id = ?',
      [invoiceId],
    );
    const creditNotesTotal = round2(cnRows[0]?.credit_notes_total || 0);
    const dueAmount = round2(
      Math.max(0, Number(inv.total_amount) - Number(inv.paid_amount) - creditNotesTotal),
    );

    if (dueAmount <= 0) {
      throw new AppError('Invoice is already fully paid', 400);
    }

    if (amount > dueAmount) {
      throw new AppError(
        `Payment amount (₹${amount.toFixed(2)}) exceeds the remaining due amount (₹${dueAmount.toFixed(2)})`,
        400,
      );
    }

    // Insert payment only — trg_payments_after_insert updates invoices.paid_amount & status
    const [insertResult] = await conn.query(
      `INSERT INTO payments
        (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [invoiceId, paidOn, amount, mode, referenceNumber, notes, req.user.user_id],
    );

    await conn.commit();

    const [paymentRows] = await pool.query(
      `SELECT p.*,
              p.payment_method AS mode,
              p.payment_date AS paid_on,
              u.full_name AS recorded_by_name
         FROM payments p
         INNER JOIN users u ON u.id = p.recorded_by
        WHERE p.id = ?
        LIMIT 1`,
      [insertResult.insertId],
    );

    const [updatedInvoiceRows] = await pool.query(
      `SELECT id AS invoice_id,
              invoice_number,
              total_amount,
              paid_amount,
              ? AS credit_notes_total,
              GREATEST(0.00, ROUND(total_amount - paid_amount - ?, 2)) AS balance_due,
              status
         FROM invoices
        WHERE id = ?
        LIMIT 1`,
      [creditNotesTotal, creditNotesTotal, invoiceId],
    );

    return sendSuccess(
      res,
      {
        payment: paymentRows[0],
        invoice: updatedInvoiceRows[0],
      },
      `Payment of ₹${amount.toFixed(2)} recorded successfully`,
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
  listOutstanding,
  listPayments,
  listPaymentsByInvoice,
  recordPayment,
};
