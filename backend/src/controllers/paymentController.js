const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validatePositiveId, validateDateString } = require('../utils/validators');

const ALLOWED_PAYMENT_MODES = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'];
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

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

    let sql = `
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
    `;

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }

    sql += ' ORDER BY p.payment_date DESC, p.id DESC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, { payments: rows }, 'Payments fetched successfully');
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
              ROUND(i.total_amount - i.paid_amount, 2) AS balance_due,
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
 * Record a payment against an outstanding invoice using v_outstanding for due validation.
 * Invoice status and paid_amount update automatically via DB triggers.
 */
const recordPayment = async (req, res, next) => {
  try {
    const invoiceId = Number(req.body?.invoice_id);
    if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
      throw new AppError('Valid invoice_id is required', 400);
    }

    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      throw new AppError('Payment amount must be greater than zero', 400);
    }
    const amount = round2(rawAmount);

    const rawMode = req.body?.mode ?? req.body?.payment_method ?? 'UPI';
    const mode = String(rawMode).trim().toUpperCase();
    if (!ALLOWED_PAYMENT_MODES.includes(mode)) {
      throw new AppError(
        `Payment mode must be one of: ${ALLOWED_PAYMENT_MODES.join(', ')}`,
        400,
      );
    }

    const rawDate = req.body?.paid_on ?? req.body?.payment_date;
    const paidOn =
      validateDateString(rawDate, 'paid_on', false) || new Date().toISOString().slice(0, 10);

    const referenceNumber =
      typeof req.body?.reference_number === 'string' && req.body.reference_number.trim()
        ? req.body.reference_number.trim().slice(0, 100)
        : null;

    const notes =
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 255)
        : null;

    // Validate against v_outstanding view
    const [outstandingRows] = await pool.query(
      'SELECT invoice_id, invoice_number, balance_due, status FROM v_outstanding WHERE invoice_id = ? LIMIT 1',
      [invoiceId],
    );

    if (outstandingRows.length === 0) {
      const [invCheck] = await pool.query(
        'SELECT id, status FROM invoices WHERE id = ? LIMIT 1',
        [invoiceId],
      );
      if (invCheck.length === 0) {
        throw new AppError('Invoice not found', 404);
      }
      if (invCheck[0].status === 'CANCELLED') {
        throw new AppError('Cannot record payment for a cancelled invoice', 400);
      }
      throw new AppError('Invoice is already fully paid', 400);
    }

    const dueAmount = round2(outstandingRows[0].balance_due);
    if (amount > dueAmount) {
      throw new AppError(
        `Payment amount (₹${amount.toFixed(2)}) exceeds the remaining due amount (₹${dueAmount.toFixed(2)})`,
        400,
      );
    }

    // Insert payment only — trg_payments_after_insert updates invoices.paid_amount & status
    const [insertResult] = await pool.query(
      `INSERT INTO payments
        (invoice_id, payment_date, amount, payment_method, reference_number, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [invoiceId, paidOn, amount, mode, referenceNumber, notes, req.user.user_id],
    );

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
              ROUND(total_amount - paid_amount, 2) AS balance_due,
              status
         FROM invoices
        WHERE id = ?
        LIMIT 1`,
      [invoiceId],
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
    return next(err);
  }
};

module.exports = {
  listOutstanding,
  listPayments,
  listPaymentsByInvoice,
  recordPayment,
};
