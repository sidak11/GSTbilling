const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  validatePositiveId,
  validateNonNegativeNumber,
  validateDateString,
  validateOptionalEmail,
} = require('../utils/validators');
const { streamInvoicePdf, generateInvoicePdfBuffer } = require('../utils/invoicePdfGenerator');
const { isSmtpConfigured, sendInvoiceEmail } = require('../utils/mailer');
const { todayIST, getIndianFinancialYear } = require('../utils/dateUtils');
const { round2 } = require('../utils/money');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

/**
 * GET /api/invoices/business-settings
 * Returns seller GSTIN and state_code so frontend can preview CGST/SGST vs IGST.
 */
const getBusinessSettings = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, business_name, gstin, address, city, state, state_code, pincode,
              phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions
         FROM business_settings
        ORDER BY id ASC
        LIMIT 1`,
    );
    if (rows.length === 0) {
      throw new AppError('Business settings are not configured', 404);
    }
    return sendSuccess(res, { business: rows[0] }, 'Business settings fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/invoices
 * List invoices with customer details; supports filters by status, date range, customer_id, and search.
 */
const listInvoices = async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const fromDate = validateDateString(req.query.from_date, 'from_date', false);
    const toDate = validateDateString(req.query.to_date, 'to_date', false);
    const exactDate = validateDateString(req.query.date, 'date', false);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const rawCustomerFilter = req.query.customer_id;
    const customerId =
      rawCustomerFilter !== undefined && rawCustomerFilter !== ''
        ? validatePositiveId(rawCustomerFilter, 'customer_id')
        : null;

    const conditions = [];
    const params = [];

    if (status) {
      const allowedStatuses = ['UNPAID', 'PARTIAL', 'PAID', 'CANCELLED'];
      if (!allowedStatuses.includes(status)) {
        throw new AppError('Invalid invoice status filter', 400);
      }
      conditions.push('i.status = ?');
      params.push(status);
    }

    if (exactDate) {
      conditions.push('i.invoice_date = ?');
      params.push(exactDate);
    } else {
      if (fromDate && toDate && fromDate > toDate) {
        throw new AppError('from_date cannot be later than to_date', 400);
      }
      if (fromDate) {
        conditions.push('i.invoice_date >= ?');
        params.push(fromDate);
      }
      if (toDate) {
        conditions.push('i.invoice_date <= ?');
        params.push(toDate);
      }
    }

    if (customerId) {
      conditions.push('i.customer_id = ?');
      params.push(customerId);
    }

    if (search) {
      const like = `%${search}%`;
      conditions.push('(i.invoice_number LIKE ? OR c.name LIKE ? OR c.company_name LIKE ?)');
      params.push(like, like, like);
    }

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'i.id',
        invoice_date: 'i.invoice_date',
        invoice_number: 'i.invoice_number',
        total_amount: 'i.total_amount',
        status: 'i.status',
        customer_name: 'c.name',
      },
      defaultSortKey: 'invoice_date',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'i.id',
    });

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(*) AS total
        FROM invoices i
        INNER JOIN customers c ON c.id = i.customer_id
        ${whereClause}
    `;

    const dataSql = `
      SELECT i.*,
             (i.supply_type = 'INTER_STATE') AS is_interstate,
             COALESCE(cn.credit_notes_total, 0.00) AS credit_notes_total,
             GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE(cn.credit_notes_total, 0.00), 2)) AS balance_due,
             c.name AS customer_name,
             c.company_name AS customer_company,
             c.gstin AS customer_gstin,
             c.state AS customer_state,
             c.state_code AS customer_state_code,
             u.full_name AS created_by_name,
             (SELECT COUNT(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
        FROM invoices i
        INNER JOIN customers c ON c.id = i.customer_id
        INNER JOIN users u ON u.id = i.created_by
        LEFT JOIN (
          SELECT invoice_id, ROUND(SUM(total_amount), 2) AS credit_notes_total
            FROM credit_notes
           GROUP BY invoice_id
        ) cn ON cn.invoice_id = i.id
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { invoices: rows, pagination }, 'Invoices fetched successfully');
  } catch (err) {
    return next(err);
  }
};

const fetchInvoiceDetailById = async (rawId) => {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid invoice ID', 400);
  }

  const [invoiceRows] = await pool.query(
    `SELECT i.*,
            (i.supply_type = 'INTER_STATE') AS is_interstate,
            COALESCE(cn.credit_notes_total, 0.00) AS credit_notes_total,
            GREATEST(0.00, ROUND(i.total_amount - i.paid_amount - COALESCE(cn.credit_notes_total, 0.00), 2)) AS balance_due,
            c.name AS customer_name,
            c.company_name AS customer_company,
            c.gstin AS customer_gstin,
            c.email AS customer_email,
            c.phone AS customer_phone,
            c.address AS customer_address,
            c.city AS customer_city,
            c.state AS customer_state,
            c.state_code AS customer_state_code,
            c.pincode AS customer_pincode,
            u.full_name AS created_by_name
       FROM invoices i
       INNER JOIN customers c ON c.id = i.customer_id
       INNER JOIN users u ON u.id = i.created_by
       LEFT JOIN (
         SELECT invoice_id, ROUND(SUM(total_amount), 2) AS credit_notes_total
           FROM credit_notes
          WHERE invoice_id = ?
          GROUP BY invoice_id
       ) cn ON cn.invoice_id = i.id
      WHERE i.id = ?
      LIMIT 1`,
    [id, id],
  );

  if (invoiceRows.length === 0) {
    throw new AppError('Invoice not found', 404);
  }

  const [items] = await pool.query(
    `SELECT ii.*,
            p.sku,
            p.name AS product_name,
            p.hsn_code,
            p.unit,
            COALESCE((SELECT SUM(cni.quantity) FROM credit_note_items cni WHERE cni.invoice_item_id = ii.id), 0) AS returned_qty
       FROM invoice_items ii
       INNER JOIN products p ON p.id = ii.product_id
      WHERE ii.invoice_id = ?
      ORDER BY ii.id ASC`,
    [id],
  );

  const [payments] = await pool.query(
    `SELECT p.*, u.full_name AS recorded_by_name
       FROM payments p
       INNER JOIN users u ON u.id = p.recorded_by
      WHERE p.invoice_id = ?
      ORDER BY p.payment_date DESC, p.id DESC`,
    [id],
  );

  const [creditNotes] = await pool.query(
    `SELECT cn.*, u.full_name AS created_by_name
       FROM credit_notes cn
       INNER JOIN users u ON u.id = cn.created_by
      WHERE cn.invoice_id = ?
      ORDER BY cn.note_date DESC, cn.id DESC`,
    [id],
  );

  const [businessRows] = await pool.query(
    `SELECT business_name, gstin, address, city, state, state_code, pincode,
            phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions
       FROM business_settings
      ORDER BY id ASC
      LIMIT 1`,
  );

  return {
    invoice: invoiceRows[0],
    items,
    payments,
    credit_notes: creditNotes,
    business: businessRows[0] || null,
    smtp_configured: isSmtpConfigured(),
  };
};

/**
 * GET /api/invoices/:id
 * Return full invoice header, customer & seller details, line items, and payments.
 */
const getInvoiceById = async (req, res, next) => {
  try {
    const detail = await fetchInvoiceDetailById(req.params.id);
    return sendSuccess(res, detail, 'Invoice details fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/invoices/:id/pdf
 * Stream a GST Tax Invoice PDF generated via PDFKit.
 */
const downloadInvoicePdf = async (req, res, next) => {
  try {
    const detail = await fetchInvoiceDetailById(req.params.id);
    return await streamInvoicePdf(res, detail);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/invoices/:id/email
 * Generate the invoice PDF and email it via Nodemailer SMTP.
 */
const emailInvoice = async (req, res, next) => {
  try {
    if (!isSmtpConfigured()) {
      throw new AppError('Email sending is not configured (missing SMTP environment variables)', 503);
    }

    const detail = await fetchInvoiceDetailById(req.params.id);
    const providedEmail = validateOptionalEmail(req.body?.email);
    const recipient = providedEmail || validateOptionalEmail(detail.invoice.customer_email);

    if (!recipient) {
      throw new AppError('Customer email address is required to email this invoice', 400);
    }

    const pdfBuffer = await generateInvoicePdfBuffer(detail);
    await sendInvoiceEmail({
      to: recipient,
      invoice: detail.invoice,
      business: detail.business,
      pdfBuffer,
    });

    return sendSuccess(
      res,
      { sent_to: recipient, invoice_number: detail.invoice.invoice_number },
      `Invoice ${detail.invoice.invoice_number} emailed to ${recipient}`,
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/invoices
 * Create an invoice and its line items in a single transaction.
 * Stock validation & deduction are handled strictly by database triggers.
 */
const createInvoice = async (req, res, next) => {
  let rawCustomerId;
  let invoiceDate;
  let dueDate;
  let discountAmount = 0;

  try {
    rawCustomerId = validatePositiveId(req.body?.customer_id, 'customer_id');
    invoiceDate =
      validateDateString(req.body?.invoice_date, 'invoice_date', false) || todayIST();
    dueDate = validateDateString(req.body?.due_date, 'due_date', false);

    if (dueDate && dueDate < invoiceDate) {
      throw new AppError('due_date cannot be earlier than invoice_date', 400);
    }

    discountAmount = validateNonNegativeNumber(req.body?.discount_amount, 'Discount amount', 0);
  } catch (validationErr) {
    return next(validationErr);
  }

  const notes =
    typeof req.body?.notes === 'string' && req.body.notes.trim()
      ? req.body.notes.trim().slice(0, 500)
      : null;

  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
  if (rawItems.length === 0) {
    return next(new AppError('At least one invoice item is required', 400));
  }

  const validatedItems = [];
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const item = rawItems[idx] || {};
    const productId = Number(item.product_id);
    const quantity = Number(item.quantity);

    if (!Number.isInteger(productId) || productId <= 0) {
      return next(new AppError(`Item #${idx + 1}: valid product_id is required`, 400));
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return next(new AppError(`Item #${idx + 1}: quantity must be a positive whole number`, 400));
    }
    validatedItems.push({ product_id: productId, quantity });
  }

  // Merge duplicate product_ids by summing quantities and sort by product_id for consistent lock order
  const mergedQtyByProduct = new Map();
  for (const item of validatedItems) {
    mergedQtyByProduct.set(
      item.product_id,
      (mergedQtyByProduct.get(item.product_id) || 0) + item.quantity,
    );
  }
  const normalizedItems = Array.from(mergedQtyByProduct.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([product_id, quantity]) => ({ product_id, quantity }));

  const conn = await pool.getConnection();
  let currentProductName = '';

  const runCreateInvoiceTransaction = async () => {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    // 1. Load business state_code and invoice prefix
    const [businessRows] = await conn.query(
      'SELECT state_code, invoice_prefix FROM business_settings ORDER BY id ASC LIMIT 1',
    );
    if (businessRows.length === 0) {
      throw new AppError('Business settings are not configured', 500);
    }
    const business = businessRows[0];

    // 2. Load customer state_code
    const [customerRows] = await conn.query(
      'SELECT id, name, state_code FROM customers WHERE id = ? LIMIT 1',
      [rawCustomerId],
    );
    if (customerRows.length === 0) {
      throw new AppError('Selected customer does not exist', 404);
    }
    const customer = customerRows[0];

    const isInterstate = String(business.state_code) !== String(customer.state_code);
    const supplyType = isInterstate ? 'INTER_STATE' : 'INTRA_STATE';

    // 3. Fetch each product's authoritative price and GST rate from DB (never trust client values)
    const preDiscountItems = [];
    let preDiscountSubtotal = 0;

    for (const item of normalizedItems) {
      const [productRows] = await conn.query(
        'SELECT id, name, selling_price, gst_rate, is_active FROM products WHERE id = ? LIMIT 1',
        [item.product_id],
      );
      if (productRows.length === 0) {
        throw new AppError(`Product ID ${item.product_id} does not exist`, 404);
      }

      const product = productRows[0];
      if (!product.is_active) {
        throw new AppError(`Product "${product.name}" is inactive and cannot be billed`, 400);
      }

      const unitPrice = round2(product.selling_price);
      const gstRate = round2(product.gst_rate);
      const grossAmount = round2(unitPrice * item.quantity);

      preDiscountSubtotal = round2(preDiscountSubtotal + grossAmount);
      preDiscountItems.push({
        product_id: product.id,
        product_name: product.name,
        quantity: item.quantity,
        unit_price: unitPrice,
        gst_rate: gstRate,
        gross_amount: grossAmount,
      });
    }

    if (discountAmount > preDiscountSubtotal) {
      throw new AppError(
        `Discount amount (₹${discountAmount.toFixed(2)}) cannot exceed total pre-discount taxable value (₹${preDiscountSubtotal.toFixed(2)})`,
        400,
      );
    }

    // Distribute invoice discount proportionally; remainder goes to the last line so sum matches exactly
    const computedItems = [];
    let allocatedDiscount = 0;
    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    for (let idx = 0; idx < preDiscountItems.length; idx += 1) {
      const item = preDiscountItems[idx];
      let lineDiscount = 0;

      if (discountAmount > 0 && preDiscountSubtotal > 0) {
        if (idx === preDiscountItems.length - 1) {
          lineDiscount = round2(discountAmount - allocatedDiscount);
        } else {
          const rawShare = round2((item.gross_amount / preDiscountSubtotal) * discountAmount);
          lineDiscount = Math.min(
            item.gross_amount,
            Math.max(0, rawShare),
            round2(discountAmount - allocatedDiscount),
          );
          allocatedDiscount = round2(allocatedDiscount + lineDiscount);
        }
      }

      const taxableValue = round2(item.gross_amount - lineDiscount);

      let cgst = 0;
      let sgst = 0;
      let igst = 0;

      if (isInterstate) {
        igst = round2((taxableValue * item.gst_rate) / 100);
      } else {
        cgst = round2((taxableValue * item.gst_rate) / 200);
        sgst = round2((taxableValue * item.gst_rate) / 200);
      }

      const lineTotal = round2(taxableValue + cgst + sgst + igst);

      subtotal = round2(subtotal + taxableValue);
      cgstTotal = round2(cgstTotal + cgst);
      sgstTotal = round2(sgstTotal + sgst);
      igstTotal = round2(igstTotal + igst);

      computedItems.push({
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount_amount: lineDiscount,
        gst_rate: item.gst_rate,
        taxable_amount: taxableValue,
        cgst_amount: cgst,
        sgst_amount: sgst,
        igst_amount: igst,
        line_total: lineTotal,
      });
    }

    const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
    const grandTotal = round2(subtotal + totalTax);

    // 4. Generate concurrency-safe sequential invoice number per Financial Year (<prefix>/<FY>/<seq>)
    const prefix = String(business.invoice_prefix || 'INV').trim().toUpperCase();
    const fy = getIndianFinancialYear(invoiceDate);

    const [seqResult] = await conn.query(
      `INSERT INTO invoice_sequences (prefix, fy, last_no)
       VALUES (?, ?, LAST_INSERT_ID(1))
       ON DUPLICATE KEY UPDATE last_no = LAST_INSERT_ID(last_no + 1)`,
      [prefix, fy],
    );

    const nextSequence = Number(seqResult.insertId);
    const invoiceNumber = `${prefix}/${fy}/${String(nextSequence).padStart(4, '0')}`;

    // 5. Insert invoice header
    const [invResult] = await conn.query(
      `INSERT INTO invoices
        (invoice_number, customer_id, created_by, invoice_date, due_date, supply_type, discount_amount, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoiceNumber,
        customer.id,
        req.user.user_id,
        invoiceDate,
        dueDate,
        supplyType,
        discountAmount,
        notes,
      ],
    );

    const invoiceId = invResult.insertId;

    // 6. Insert invoice items in sorted product_id order (DB triggers validate & deduct stock)
    for (const line of computedItems) {
      currentProductName = line.product_name;
      await conn.query(
        `INSERT INTO invoice_items
          (invoice_id, product_id, quantity, unit_price, discount_amount, gst_rate, taxable_amount, cgst_amount, sgst_amount, igst_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invoiceId,
          line.product_id,
          line.quantity,
          line.unit_price,
          line.discount_amount,
          line.gst_rate,
          line.taxable_amount,
          line.cgst_amount,
          line.sgst_amount,
          line.igst_amount,
          line.line_total,
        ],
      );
    }

    // 7. Update invoice totals explicitly
    await conn.query(
      `UPDATE invoices
          SET subtotal = ?,
              cgst_amount = ?,
              sgst_amount = ?,
              igst_amount = ?,
              total_tax = ?,
              total_amount = ?
        WHERE id = ?`,
      [subtotal, cgstTotal, sgstTotal, igstTotal, totalTax, grandTotal, invoiceId],
    );

    await conn.commit();
    return { invoiceId, invoiceNumber, isInterstate };
  };

  try {
    let txResult = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        txResult = await runCreateInvoiceTransaction();
        break;
      } catch (txErr) {
        await conn.rollback();
        if (txErr.code === 'ER_LOCK_DEADLOCK' && attempt === 1) {
          continue;
        }
        throw txErr;
      }
    }

    const { invoiceId, invoiceNumber, isInterstate } = txResult;

    const [createdInvoiceRows] = await pool.query(
      `SELECT i.*,
              (i.supply_type = 'INTER_STATE') AS is_interstate,
              0.00 AS credit_notes_total,
              ROUND(i.total_amount - i.paid_amount, 2) AS balance_due,
              c.name AS customer_name,
              c.company_name AS customer_company
         FROM invoices i
         INNER JOIN customers c ON c.id = i.customer_id
        WHERE i.id = ?
        LIMIT 1`,
      [invoiceId],
    );

    const [createdItems] = await pool.query(
      `SELECT ii.*, p.sku, p.name AS product_name, p.hsn_code, p.unit
         FROM invoice_items ii
         INNER JOIN products p ON p.id = ii.product_id
        WHERE ii.invoice_id = ?
        ORDER BY ii.id ASC`,
      [invoiceId],
    );

    return sendSuccess(
      res,
      {
        invoice: createdInvoiceRows[0],
        items: createdItems,
        is_interstate: isInterstate,
      },
      `Invoice ${invoiceNumber} created successfully`,
      201,
    );
  } catch (err) {
    if (err.errno === 1644 || err.sqlState === '45000') {
      const triggerMsg = err.sqlMessage || err.message || 'Database trigger rejected invoice item';
      if (triggerMsg.toLowerCase().includes('insufficient stock') && currentProductName) {
        return next(new AppError(`Insufficient stock for "${currentProductName}"`, 400));
      }
      return next(new AppError(triggerMsg, 400));
    }

    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

/**
 * PATCH /api/invoices/:id/cancel
 * Mark an invoice as CANCELLED inside a transaction.
 * Database trigger trg_invoices_after_update restores item stock and inserts 'RETURN' rows in stock_movements.
 */
const cancelInvoice = async (req, res, next) => {
  let id;
  try {
    id = validatePositiveId(req.params.id, 'invoice ID');
  } catch (err) {
    return next(err);
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [rows] = await conn.query(
      'SELECT id, invoice_number, status, paid_amount FROM invoices WHERE id = ? FOR UPDATE',
      [id],
    );

    if (rows.length === 0) {
      throw new AppError('Invoice not found', 404);
    }

    const invoice = rows[0];
    if (invoice.status === 'CANCELLED') {
      throw new AppError(`Invoice ${invoice.invoice_number} is already cancelled`, 400);
    }

    if (Number(invoice.paid_amount) > 0) {
      throw new AppError('Invoice has payments - issue a credit note instead', 400);
    }

    const [cnRows] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM credit_notes WHERE invoice_id = ?',
      [id],
    );
    if (Number(cnRows[0]?.cnt || 0) > 0) {
      throw new AppError('Invoice already has credit notes issued and cannot be cancelled', 400);
    }

    await conn.query("UPDATE invoices SET status = 'CANCELLED' WHERE id = ?", [id]);
    await conn.commit();

    const detail = await fetchInvoiceDetailById(id);
    return sendSuccess(
      res,
      detail,
      `Invoice ${invoice.invoice_number} cancelled and stock restored`,
    );
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

module.exports = {
  getBusinessSettings,
  listInvoices,
  getInvoiceById,
  downloadInvoicePdf,
  emailInvoice,
  createInvoice,
  cancelInvoice,
};
