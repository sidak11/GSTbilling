const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  requireString,
  validateDateString,
} = require('../utils/validators');
const { todayIST, getIndianFinancialYear } = require('../utils/dateUtils');
const { streamCreditNotePdf } = require('../utils/creditNotePdfGenerator');
const { round2 } = require('../utils/money');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const fetchCreditNoteDetailById = async (rawId) => {
  const id = validatePositiveId(rawId, 'credit note ID');

  const [cnRows] = await pool.query(
    `SELECT cn.*,
            i.invoice_number,
            i.invoice_date,
            i.supply_type,
            (i.supply_type = 'INTER_STATE') AS is_interstate,
            c.name AS customer_name,
            c.company_name AS customer_company,
            c.gstin AS customer_gstin,
            c.address AS customer_address,
            c.city AS customer_city,
            c.state AS customer_state,
            c.state_code AS customer_state_code,
            c.pincode AS customer_pincode,
            u.full_name AS created_by_name
       FROM credit_notes cn
       INNER JOIN invoices i ON i.id = cn.invoice_id
       INNER JOIN customers c ON c.id = cn.customer_id
       INNER JOIN users u ON u.id = cn.created_by
      WHERE cn.id = ?
      LIMIT 1`,
    [id],
  );

  if (cnRows.length === 0) {
    throw new AppError('Credit note not found', 404);
  }

  const [items] = await pool.query(
    `SELECT cni.*,
            ii.quantity AS original_quantity,
            ii.unit_price,
            ii.gst_rate,
            p.sku,
            p.name AS product_name,
            p.hsn_code,
            p.unit
       FROM credit_note_items cni
       INNER JOIN invoice_items ii ON ii.id = cni.invoice_item_id
       INNER JOIN products p ON p.id = cni.product_id
      WHERE cni.credit_note_id = ?
      ORDER BY cni.id ASC`,
    [id],
  );

  const [businessRows] = await pool.query(
    'SELECT business_name, gstin, address, city, state, state_code, pincode, phone, email FROM business_settings ORDER BY id ASC LIMIT 1',
  );

  return {
    credit_note: cnRows[0],
    items,
    business: businessRows[0] || null,
  };
};

/**
 * GET /api/credit-notes
 * List credit notes with optional ?invoice_id= and ?search= filters.
 */
const listCreditNotes = async (req, res, next) => {
  try {
    const rawInvoiceId = req.query.invoice_id;
    const invoiceId =
      rawInvoiceId !== undefined && rawInvoiceId !== ''
        ? validatePositiveId(rawInvoiceId, 'invoice_id')
        : null;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const conditions = [];
    const params = [];

    if (invoiceId) {
      conditions.push('cn.invoice_id = ?');
      params.push(invoiceId);
    }
    if (search) {
      const like = `%${search}%`;
      conditions.push('(cn.credit_note_number LIKE ? OR i.invoice_number LIKE ? OR c.name LIKE ?)');
      params.push(like, like, like);
    }

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'cn.id',
        note_date: 'cn.note_date',
        credit_note_number: 'cn.credit_note_number',
        total_amount: 'cn.total_amount',
        customer_name: 'c.name',
      },
      defaultSortKey: 'note_date',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'cn.id',
    });

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(*) AS total
        FROM credit_notes cn
        INNER JOIN invoices i ON i.id = cn.invoice_id
        INNER JOIN customers c ON c.id = cn.customer_id
        ${whereClause}
    `;
    const dataSql = `
      SELECT cn.*,
             i.invoice_number,
             i.supply_type,
             c.name AS customer_name,
             c.company_name AS customer_company,
             u.full_name AS created_by_name,
             (SELECT COUNT(*) FROM credit_note_items cni WHERE cni.credit_note_id = cn.id) AS item_count
        FROM credit_notes cn
        INNER JOIN invoices i ON i.id = cn.invoice_id
        INNER JOIN customers c ON c.id = cn.customer_id
        INNER JOIN users u ON u.id = cn.created_by
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(
      res,
      { credit_notes: rows, pagination },
      'Credit notes fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/credit-notes/:id
 */
const getCreditNoteById = async (req, res, next) => {
  try {
    const detail = await fetchCreditNoteDetailById(req.params.id);
    return sendSuccess(res, detail, 'Credit note details fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/credit-notes/:id/pdf
 */
const downloadCreditNotePdf = async (req, res, next) => {
  try {
    const detail = await fetchCreditNoteDetailById(req.params.id);
    return streamCreditNotePdf(res, {
      creditNote: detail.credit_note,
      items: detail.items,
      business: detail.business,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/credit-notes
 * Create a GST credit note against an existing non-cancelled invoice.
 * Stock restoration, over-return guard, and header totals are enforced by DB triggers.
 */
const createCreditNote = async (req, res, next) => {
  let invoiceId;
  let reason;
  let noteDate;
  const validatedItems = [];

  try {
    invoiceId = validatePositiveId(req.body?.invoice_id, 'invoice_id');
    reason = requireString(req.body?.reason, 'Reason', 255);
    noteDate = validateDateString(req.body?.note_date, 'note_date', false) || todayIST();

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      throw new AppError('At least one credit note item is required', 400);
    }

    const seenLineIds = new Set();
    for (let idx = 0; idx < rawItems.length; idx += 1) {
      const entry = rawItems[idx] || {};
      const invoiceItemId = validatePositiveId(
        entry.invoice_item_id,
        `item #${idx + 1} invoice_item_id`,
      );
      const quantity = Number(entry.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new AppError(`Item #${idx + 1}: quantity must be a positive whole number`, 400);
      }
      if (seenLineIds.has(invoiceItemId)) {
        throw new AppError(`Duplicate invoice_item_id ${invoiceItemId} in credit note items`, 400);
      }
      seenLineIds.add(invoiceItemId);
      validatedItems.push({ invoice_item_id: invoiceItemId, quantity });
    }
  } catch (validationErr) {
    return next(validationErr);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    // 1. Lock parent invoice
    const [invRows] = await conn.query(
      'SELECT id, invoice_number, customer_id, invoice_date, supply_type, status FROM invoices WHERE id = ? FOR UPDATE',
      [invoiceId],
    );
    if (invRows.length === 0) {
      throw new AppError('Invoice not found', 404);
    }
    const invoice = invRows[0];
    if (invoice.status === 'CANCELLED') {
      throw new AppError('Cannot issue a credit note for a cancelled invoice', 400);
    }

    // 2. Validate each invoice line & compute tax strictly from original line's rate & supply_type
    const isInterstate = invoice.supply_type === 'INTER_STATE';
    const computedLines = [];

    for (const item of validatedItems) {
      const [lineRows] = await conn.query(
        `SELECT ii.id,
                ii.invoice_id,
                ii.product_id,
                ii.quantity,
                ii.gst_rate,
                ii.taxable_amount,
                p.name AS product_name
           FROM invoice_items ii
           INNER JOIN products p ON p.id = ii.product_id
          WHERE ii.id = ?
          FOR UPDATE`,
        [item.invoice_item_id],
      );

      if (lineRows.length === 0) {
        throw new AppError(`Invoice item #${item.invoice_item_id} not found`, 404);
      }

      const origLine = lineRows[0];
      if (Number(origLine.invoice_id) !== invoiceId) {
        throw new AppError(
          `Invoice item #${item.invoice_item_id} does not belong to invoice ${invoice.invoice_number}`,
          400,
        );
      }

      const [retRows] = await conn.query(
        'SELECT COALESCE(SUM(quantity), 0) AS already_returned FROM credit_note_items WHERE invoice_item_id = ?',
        [origLine.id],
      );

      const alreadyReturned = Number(retRows[0]?.already_returned || 0);
      const remainingQty = Number(origLine.quantity) - alreadyReturned;

      if (item.quantity > remainingQty) {
        throw new AppError(
          `Cannot return ${item.quantity} unit(s) of "${origLine.product_name}"; only ${remainingQty} remaining`,
          400,
        );
      }

      const taxableAmount = round2(
        (Number(origLine.taxable_amount) / Number(origLine.quantity)) * item.quantity,
      );
      const gstRate = Number(origLine.gst_rate);
      const cgstAmount = isInterstate ? 0 : round2((taxableAmount * gstRate) / 200);
      const sgstAmount = isInterstate ? 0 : round2((taxableAmount * gstRate) / 200);
      const igstAmount = isInterstate ? round2((taxableAmount * gstRate) / 100) : 0;
      const lineTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount);

      computedLines.push({
        invoice_item_id: origLine.id,
        product_id: origLine.product_id,
        quantity: item.quantity,
        taxable_amount: taxableAmount,
        cgst_amount: cgstAmount,
        sgst_amount: sgstAmount,
        igst_amount: igstAmount,
        line_total: lineTotal,
      });
    }

    // 3. Concurrency-safe credit note number: CN/<FY>/<seq>
    const fy = getIndianFinancialYear(noteDate);
    const [seqResult] = await conn.query(
      `INSERT INTO invoice_sequences (prefix, fy, last_no)
       VALUES ('CN', ?, LAST_INSERT_ID(1))
       ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`,
      [fy],
    );
    const nextSeq = Number(seqResult.insertId);
    const creditNoteNumber = `CN/${fy}/${String(nextSeq).padStart(4, '0')}`;

    // 4. Insert credit_notes header
    const [cnResult] = await conn.query(
      `INSERT INTO credit_notes
        (credit_note_number, invoice_id, customer_id, created_by, note_date, reason)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [creditNoteNumber, invoice.id, invoice.customer_id, req.user.user_id, noteDate, reason],
    );
    const creditNoteId = cnResult.insertId;

    // 5. Insert credit_note_items (DB triggers validate remaining qty, restore stock, log movement & update header totals)
    for (const line of computedLines) {
      await conn.query(
        `INSERT INTO credit_note_items
          (credit_note_id, invoice_item_id, product_id, quantity, taxable_amount, cgst_amount, sgst_amount, igst_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          creditNoteId,
          line.invoice_item_id,
          line.product_id,
          line.quantity,
          line.taxable_amount,
          line.cgst_amount,
          line.sgst_amount,
          line.igst_amount,
          line.line_total,
        ],
      );
    }

    await conn.commit();

    const detail = await fetchCreditNoteDetailById(creditNoteId);
    return sendSuccess(
      res,
      detail,
      `Credit note ${creditNoteNumber} created successfully`,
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
  listCreditNotes,
  getCreditNoteById,
  downloadCreditNotePdf,
  createCreditNote,
};
