/**
 * ============================================================================
 * GST Billing & Inventory Management System - Report & Dashboard SQL Queries
 * Kept in a dedicated module for clarity, auditability, and viva walkthroughs.
 * ============================================================================
 */

/**
 * 1. Dashboard KPI: Today's sales total and invoice count (excludes CANCELLED)
 */
const DASHBOARD_TODAY_SALES_SQL = `
  SELECT
    COUNT(*) AS today_invoices,
    COALESCE(ROUND(SUM(total_amount), 2), 0.00) AS today_sales
  FROM invoices
  WHERE status <> 'CANCELLED'
    AND invoice_date = CURDATE()
`;

/**
 * 2. Dashboard KPI: Current month's sales total and invoice count (excludes CANCELLED)
 */
const DASHBOARD_MONTH_SALES_SQL = `
  SELECT
    COUNT(*) AS month_invoices,
    COALESCE(ROUND(SUM(total_amount), 2), 0.00) AS month_sales
  FROM invoices
  WHERE status <> 'CANCELLED'
    AND DATE_FORMAT(invoice_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
`;

/**
 * 3. Dashboard KPI: Total outstanding balance across open invoices (from v_outstanding)
 */
const DASHBOARD_TOTAL_OUTSTANDING_SQL = `
  SELECT
    COUNT(*) AS open_invoices,
    COALESCE(ROUND(SUM(balance_due), 2), 0.00) AS total_outstanding
  FROM v_outstanding
`;

/**
 * 4. Dashboard KPI: Count of active low-stock / out-of-stock products (from v_low_stock)
 */
const DASHBOARD_LOW_STOCK_COUNT_SQL = `
  SELECT COUNT(*) AS low_stock_count
  FROM v_low_stock
`;

/**
 * 5. Dashboard Chart (Line): Monthly sales trend from v_monthly_gst
 */
const DASHBOARD_MONTHLY_SALES_SQL = `
  SELECT
    billing_month,
    invoice_count,
    total_taxable_value,
    total_gst_collected,
    gross_revenue,
    total_collected
  FROM v_monthly_gst
  ORDER BY billing_month ASC
  LIMIT 12
`;

/**
 * 6. Dashboard Chart (Bar): Top 5 products by revenue (excludes CANCELLED invoices)
 */
const DASHBOARD_TOP_PRODUCTS_SQL = `
  SELECT
    p.id AS product_id,
    p.sku,
    p.name AS product_name,
    SUM(ii.quantity) AS units_sold,
    ROUND(SUM(ii.line_total), 2) AS total_revenue
  FROM invoice_items ii
  INNER JOIN invoices i ON i.id = ii.invoice_id
  INNER JOIN products p ON p.id = ii.product_id
  WHERE i.status <> 'CANCELLED'
  GROUP BY p.id, p.sku, p.name
  ORDER BY total_revenue DESC
  LIMIT 5
`;

/**
 * 7. Report 1: Monthly GST Summary from v_monthly_gst with optional date range filter
 */
const buildMonthlyGstReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = [];
  if (hasFromDate) conditions.push("billing_month >= DATE_FORMAT(?, '%Y-%m')");
  if (hasToDate) conditions.push("billing_month <= DATE_FORMAT(?, '%Y-%m')");

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return `
    SELECT
      billing_month,
      invoice_count,
      total_taxable_value,
      total_cgst,
      total_sgst,
      total_igst,
      total_gst_collected,
      gross_revenue,
      total_collected,
      total_outstanding
    FROM v_monthly_gst
    ${whereClause}
    ORDER BY billing_month DESC
  `;
};

/**
 * 7b. Monthly Input Tax Credit (ITC) Summary from v_input_tax_credit
 */
const buildItcReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = [];
  if (hasFromDate) conditions.push("billing_month >= DATE_FORMAT(?, '%Y-%m')");
  if (hasToDate) conditions.push("billing_month <= DATE_FORMAT(?, '%Y-%m')");

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return `
    SELECT
      billing_month,
      purchase_count,
      total_taxable_value,
      total_itc_cgst,
      total_itc_sgst,
      total_itc_igst,
      total_itc,
      total_purchase_value,
      total_paid
    FROM v_input_tax_credit
    ${whereClause}
    ORDER BY billing_month DESC
  `;
};

/**
 * 8. Report 2: Customer-wise Sales Report with optional invoice_date range filter
 */
const buildCustomerSalesReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ["i.status <> 'CANCELLED'"];
  if (hasFromDate) conditions.push('i.invoice_date >= ?');
  if (hasToDate) conditions.push('i.invoice_date <= ?');

  return `
    SELECT
      c.id AS customer_id,
      c.name AS customer_name,
      COALESCE(c.company_name, 'Individual (B2C)') AS company_name,
      COALESCE(c.gstin, 'Unregistered') AS gstin,
      c.state,
      c.state_code,
      COUNT(i.id) AS invoice_count,
      ROUND(SUM(i.subtotal), 2) AS taxable_value,
      ROUND(SUM(i.cgst_amount), 2) AS total_cgst,
      ROUND(SUM(i.sgst_amount), 2) AS total_sgst,
      ROUND(SUM(i.igst_amount), 2) AS total_igst,
      ROUND(SUM(i.total_tax), 2) AS total_gst,
      ROUND(SUM(i.total_amount), 2) AS total_billed,
      ROUND(SUM(i.paid_amount), 2) AS total_paid,
      ROUND(SUM(i.total_amount - i.paid_amount), 2) AS outstanding_balance
    FROM customers c
    INNER JOIN invoices i ON i.customer_id = c.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY c.id, c.name, c.company_name, c.gstin, c.state, c.state_code
    ORDER BY total_billed DESC
  `;
};

/**
 * 9. Report 3: Product-wise Sales Report with optional invoice_date range filter
 */
const buildProductSalesReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ["i.status <> 'CANCELLED'"];
  if (hasFromDate) conditions.push('i.invoice_date >= ?');
  if (hasToDate) conditions.push('i.invoice_date <= ?');

  return `
    SELECT
      p.id AS product_id,
      p.sku,
      p.name AS product_name,
      cat.name AS category_name,
      p.hsn_code,
      p.gst_rate,
      p.stock_qty AS current_stock,
      SUM(ii.quantity) AS units_sold,
      ROUND(SUM(ii.taxable_amount), 2) AS taxable_sales,
      ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_gst,
      ROUND(SUM(ii.line_total), 2) AS total_revenue
    FROM invoice_items ii
    INNER JOIN invoices i ON i.id = ii.invoice_id
    INNER JOIN products p ON p.id = ii.product_id
    INNER JOIN categories cat ON cat.id = p.category_id
    WHERE ${conditions.join(' AND ')}
    GROUP BY p.id, p.sku, p.name, cat.name, p.hsn_code, p.gst_rate, p.stock_qty
    ORDER BY total_revenue DESC
  `;
};

/**
 * 10. GSTR-1 B2B Report (Table 4):
 * Outward taxable supplies to GST-registered customers (customers.gstin IS NOT NULL),
 * broken down per invoice AND per GST slab rate so multi-rate invoices show rate-wise tax.
 */
const buildGstr1B2bReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = [
    "i.status <> 'CANCELLED'",
    "c.gstin IS NOT NULL AND TRIM(c.gstin) <> ''",
  ];
  if (hasFromDate) conditions.push('i.invoice_date >= ?');
  if (hasToDate) conditions.push('i.invoice_date <= ?');

  return `
    SELECT
      i.id AS invoice_id,
      c.gstin,
      c.name AS customer_name,
      COALESCE(c.company_name, c.name) AS company_name,
      i.invoice_number,
      i.invoice_date,
      CONCAT(c.state_code, '-', c.state) AS place_of_supply,
      c.state_code,
      c.state,
      i.supply_type,
      ii.gst_rate,
      ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
      ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
      ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
      ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
      ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
      ROUND(SUM(ii.line_total), 2) AS rate_invoice_value,
      i.total_amount AS invoice_value
    FROM invoices i
    INNER JOIN customers c ON c.id = i.customer_id
    INNER JOIN invoice_items ii ON ii.invoice_id = i.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY
      i.id,
      c.gstin,
      c.name,
      c.company_name,
      i.invoice_number,
      i.invoice_date,
      c.state_code,
      c.state,
      i.supply_type,
      ii.gst_rate,
      i.total_amount
    ORDER BY i.invoice_date DESC, i.id DESC, ii.gst_rate ASC
  `;
};

/**
 * 11. GSTR-1 B2C Report (Table 7):
 * Consolidated outward supplies to unregistered customers (customers.gstin IS NULL),
 * grouped by Place of Supply (state) and GST slab rate.
 */
const buildGstr1B2cReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = [
    "i.status <> 'CANCELLED'",
    "(c.gstin IS NULL OR TRIM(c.gstin) = '')",
  ];
  if (hasFromDate) conditions.push('i.invoice_date >= ?');
  if (hasToDate) conditions.push('i.invoice_date <= ?');

  return `
    SELECT
      CONCAT(c.state_code, '-', c.state) AS place_of_supply,
      c.state_code,
      c.state,
      i.supply_type,
      ii.gst_rate,
      COUNT(DISTINCT i.id) AS invoice_count,
      ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
      ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
      ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
      ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
      ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
      ROUND(SUM(ii.line_total), 2) AS total_value
    FROM invoices i
    INNER JOIN customers c ON c.id = i.customer_id
    INNER JOIN invoice_items ii ON ii.invoice_id = i.id
    WHERE ${conditions.join(' AND ')}
    GROUP BY c.state_code, c.state, i.supply_type, ii.gst_rate
    ORDER BY c.state_code ASC, ii.gst_rate ASC
  `;
};

/**
 * 12. GSTR-1 HSN-wise Summary (Table 12):
 * Aggregates non-cancelled invoice line items by HSN/SAC code, UQC unit (products.unit),
 * and GST slab rate, showing total quantity, taxable value, and CGST/SGST/IGST split.
 */
const buildHsnSummaryReportSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ["i.status <> 'CANCELLED'"];
  if (hasFromDate) conditions.push('i.invoice_date >= ?');
  if (hasToDate) conditions.push('i.invoice_date <= ?');

  return `
    SELECT
      p.hsn_code,
      GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR '; ') AS description,
      p.unit AS uqc_unit,
      ii.gst_rate,
      SUM(ii.quantity) AS total_quantity,
      ROUND(SUM(ii.taxable_amount), 2) AS taxable_value,
      ROUND(SUM(ii.cgst_amount), 2) AS cgst_amount,
      ROUND(SUM(ii.sgst_amount), 2) AS sgst_amount,
      ROUND(SUM(ii.igst_amount), 2) AS igst_amount,
      ROUND(SUM(ii.cgst_amount + ii.sgst_amount + ii.igst_amount), 2) AS total_tax,
      ROUND(SUM(ii.line_total), 2) AS total_value
    FROM invoice_items ii
    INNER JOIN invoices i ON i.id = ii.invoice_id
    INNER JOIN products p ON p.id = ii.product_id
    WHERE ${conditions.join(' AND ')}
    GROUP BY p.hsn_code, p.unit, ii.gst_rate
    ORDER BY taxable_value DESC, p.hsn_code ASC, ii.gst_rate ASC
  `;
};

/**
 * 13. Credit Notes Register:
 * Lists GST sales returns/credit notes issued against non-cancelled invoices,
 * including linked invoice number, customer GSTIN, place of supply, reason, and tax breakup.
 */
const buildCreditNotesRegisterSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ["inv.status <> 'CANCELLED'"];
  if (hasFromDate) conditions.push('cn.note_date >= ?');
  if (hasToDate) conditions.push('cn.note_date <= ?');

  return `
    SELECT
      cn.id,
      cn.credit_note_number,
      cn.note_date,
      cn.invoice_id,
      inv.invoice_number,
      inv.invoice_date,
      c.id AS customer_id,
      c.name AS customer_name,
      COALESCE(c.company_name, 'Individual (B2C)') AS company_name,
      COALESCE(c.gstin, 'Unregistered') AS gstin,
      CONCAT(c.state_code, '-', c.state) AS place_of_supply,
      inv.supply_type,
      cn.reason,
      cn.subtotal,
      cn.cgst_amount,
      cn.sgst_amount,
      cn.igst_amount,
      cn.total_tax,
      cn.total_amount,
      u.full_name AS created_by_name
    FROM credit_notes cn
    INNER JOIN invoices inv ON inv.id = cn.invoice_id
    INNER JOIN customers c ON c.id = cn.customer_id
    INNER JOIN users u ON u.id = cn.created_by
    WHERE ${conditions.join(' AND ')}
    ORDER BY cn.note_date DESC, cn.id DESC
  `;
};

/**
 * 14. GSTR-3B Monthly Summary:
 * Combines 3 UNION ALL legs across the same date filter so MySQL/MariaDB handles months
 * that may have sales only, credit notes only, or purchases only:
 *   1) Outward supplies (non-cancelled invoices -> gross output tax)
 *   2) Credit notes (subtracted from outward taxable value & output tax in note_date month)
 *   3) Inward supplies (purchases -> eligible Input Tax Credit / ITC)
 * Net tax payable per tax head = (Output Tax - Credit Notes Tax) - ITC.
 */
const buildGstr3bSummaryReportSql = ({ hasFromDate, hasToDate }) => {
  const invConds = ["i.status <> 'CANCELLED'"];
  const cnConds = ["inv.status <> 'CANCELLED'"];
  const purConds = ['1 = 1'];

  if (hasFromDate) {
    invConds.push('i.invoice_date >= ?');
    cnConds.push('cn.note_date >= ?');
    purConds.push('p.purchase_date >= ?');
  }
  if (hasToDate) {
    invConds.push('i.invoice_date <= ?');
    cnConds.push('cn.note_date <= ?');
    purConds.push('p.purchase_date <= ?');
  }

  return `
    SELECT
      m.billing_month,
      SUM(m.invoice_count) AS invoice_count,
      SUM(m.credit_note_count) AS credit_note_count,
      SUM(m.purchase_count) AS purchase_count,
      ROUND(SUM(m.outward_taxable), 2) AS gross_outward_taxable,
      ROUND(SUM(m.cn_taxable), 2) AS credit_note_taxable,
      ROUND(SUM(m.outward_taxable - m.cn_taxable), 2) AS net_outward_taxable,
      ROUND(SUM(m.out_cgst), 2) AS gross_output_cgst,
      ROUND(SUM(m.cn_cgst), 2) AS credit_note_cgst,
      ROUND(SUM(m.out_cgst - m.cn_cgst), 2) AS output_cgst,
      ROUND(SUM(m.out_sgst), 2) AS gross_output_sgst,
      ROUND(SUM(m.cn_sgst), 2) AS credit_note_sgst,
      ROUND(SUM(m.out_sgst - m.cn_sgst), 2) AS output_sgst,
      ROUND(SUM(m.out_igst), 2) AS gross_output_igst,
      ROUND(SUM(m.cn_igst), 2) AS credit_note_igst,
      ROUND(SUM(m.out_igst - m.cn_igst), 2) AS output_igst,
      ROUND(SUM(m.out_tax - m.cn_tax), 2) AS total_output_tax,
      ROUND(SUM(m.itc_taxable), 2) AS inward_taxable,
      ROUND(SUM(m.itc_cgst), 2) AS itc_cgst,
      ROUND(SUM(m.itc_sgst), 2) AS itc_sgst,
      ROUND(SUM(m.itc_igst), 2) AS itc_igst,
      ROUND(SUM(m.itc_tax), 2) AS total_itc,
      ROUND(SUM((m.out_cgst - m.cn_cgst) - m.itc_cgst), 2) AS net_cgst_payable,
      ROUND(SUM((m.out_sgst - m.cn_sgst) - m.itc_sgst), 2) AS net_sgst_payable,
      ROUND(SUM((m.out_igst - m.cn_igst) - m.itc_igst), 2) AS net_igst_payable,
      ROUND(SUM((m.out_tax - m.cn_tax) - m.itc_tax), 2) AS total_net_tax_payable
    FROM (
      SELECT
        DATE_FORMAT(i.invoice_date, '%Y-%m') AS billing_month,
        1 AS invoice_count,
        0 AS credit_note_count,
        0 AS purchase_count,
        i.subtotal AS outward_taxable,
        0.00 AS cn_taxable,
        i.cgst_amount AS out_cgst,
        i.sgst_amount AS out_sgst,
        i.igst_amount AS out_igst,
        i.total_tax AS out_tax,
        0.00 AS cn_cgst,
        0.00 AS cn_sgst,
        0.00 AS cn_igst,
        0.00 AS cn_tax,
        0.00 AS itc_taxable,
        0.00 AS itc_cgst,
        0.00 AS itc_sgst,
        0.00 AS itc_igst,
        0.00 AS itc_tax
      FROM invoices i
      WHERE ${invConds.join(' AND ')}

      UNION ALL

      SELECT
        DATE_FORMAT(cn.note_date, '%Y-%m') AS billing_month,
        0 AS invoice_count,
        1 AS credit_note_count,
        0 AS purchase_count,
        0.00 AS outward_taxable,
        cn.subtotal AS cn_taxable,
        0.00 AS out_cgst,
        0.00 AS out_sgst,
        0.00 AS out_igst,
        0.00 AS out_tax,
        cn.cgst_amount AS cn_cgst,
        cn.sgst_amount AS cn_sgst,
        cn.igst_amount AS cn_igst,
        cn.total_tax AS cn_tax,
        0.00 AS itc_taxable,
        0.00 AS itc_cgst,
        0.00 AS itc_sgst,
        0.00 AS itc_igst,
        0.00 AS itc_tax
      FROM credit_notes cn
      INNER JOIN invoices inv ON inv.id = cn.invoice_id
      WHERE ${cnConds.join(' AND ')}

      UNION ALL

      SELECT
        DATE_FORMAT(p.purchase_date, '%Y-%m') AS billing_month,
        0 AS invoice_count,
        0 AS credit_note_count,
        1 AS purchase_count,
        0.00 AS outward_taxable,
        0.00 AS cn_taxable,
        0.00 AS out_cgst,
        0.00 AS out_sgst,
        0.00 AS out_igst,
        0.00 AS out_tax,
        0.00 AS cn_cgst,
        0.00 AS cn_sgst,
        0.00 AS cn_igst,
        0.00 AS cn_tax,
        p.subtotal AS itc_taxable,
        p.cgst_amount AS itc_cgst,
        p.sgst_amount AS itc_sgst,
        p.igst_amount AS itc_igst,
        p.total_tax AS itc_tax
      FROM purchases p
      WHERE ${purConds.join(' AND ')}
    ) AS m
    GROUP BY m.billing_month
    ORDER BY m.billing_month DESC
  `;
};

/**
 * 15a. Receivables Ageing (Customer-grouped):
 * Queries v_outstanding (which already subtracts paid_amount + credit_notes_total)
 * and buckets overdue balances relative to ? (as_of_date) into 0-30, 31-60, 61-90, and 90+ days.
 */
const buildReceivablesAgeingSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ['1 = 1'];
  if (hasFromDate) conditions.push('v.invoice_date >= ?');
  if (hasToDate) conditions.push('v.invoice_date <= ?');

  return `
    SELECT
      aged.customer_id,
      aged.customer_name,
      COALESCE(aged.customer_company, 'Individual (B2C)') AS company_name,
      aged.customer_phone AS phone,
      COUNT(*) AS open_invoices,
      MAX(aged.days_overdue) AS max_days_overdue,
      ROUND(SUM(CASE WHEN aged.days_overdue <= 30 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_0_30,
      ROUND(SUM(CASE WHEN aged.days_overdue BETWEEN 31 AND 60 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_31_60,
      ROUND(SUM(CASE WHEN aged.days_overdue BETWEEN 61 AND 90 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_61_90,
      ROUND(SUM(CASE WHEN aged.days_overdue > 90 THEN aged.balance_due ELSE 0.00 END), 2) AS bucket_90_plus,
      ROUND(SUM(aged.balance_due), 2) AS total_outstanding
    FROM (
      SELECT
        v.customer_id,
        v.customer_name,
        v.customer_company,
        v.customer_phone,
        v.balance_due,
        GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) AS days_overdue
      FROM v_outstanding v
      WHERE ${conditions.join(' AND ')}
    ) AS aged
    GROUP BY aged.customer_id, aged.customer_name, aged.customer_company, aged.customer_phone
    ORDER BY total_outstanding DESC, aged.customer_name ASC
  `;
};

/**
 * 15b. Receivables Ageing (Invoice-level detail):
 * Returns individual open invoices with exact days_overdue and ageing_bucket label.
 */
const buildReceivablesAgeingInvoicesSql = ({ hasFromDate, hasToDate }) => {
  const conditions = ['1 = 1'];
  if (hasFromDate) conditions.push('v.invoice_date >= ?');
  if (hasToDate) conditions.push('v.invoice_date <= ?');

  return `
    SELECT
      v.invoice_id,
      v.invoice_number,
      v.invoice_date,
      v.due_date,
      v.customer_id,
      v.customer_name,
      COALESCE(v.customer_company, 'Individual (B2C)') AS company_name,
      v.total_amount,
      v.paid_amount,
      v.credit_notes_total,
      v.balance_due,
      GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) AS days_overdue,
      CASE
        WHEN GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) <= 30 THEN '0-30'
        WHEN GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) <= 60 THEN '31-60'
        WHEN GREATEST(0, DATEDIFF(?, COALESCE(v.due_date, v.invoice_date))) <= 90 THEN '61-90'
        ELSE '90+'
      END AS ageing_bucket
    FROM v_outstanding v
    WHERE ${conditions.join(' AND ')}
    ORDER BY days_overdue DESC, v.balance_due DESC
  `;
};

module.exports = {
  DASHBOARD_TODAY_SALES_SQL,
  DASHBOARD_MONTH_SALES_SQL,
  DASHBOARD_TOTAL_OUTSTANDING_SQL,
  DASHBOARD_LOW_STOCK_COUNT_SQL,
  DASHBOARD_MONTHLY_SALES_SQL,
  DASHBOARD_TOP_PRODUCTS_SQL,
  buildMonthlyGstReportSql,
  buildItcReportSql,
  buildCustomerSalesReportSql,
  buildProductSalesReportSql,
  buildGstr1B2bReportSql,
  buildGstr1B2cReportSql,
  buildHsnSummaryReportSql,
  buildCreditNotesRegisterSql,
  buildGstr3bSummaryReportSql,
  buildReceivablesAgeingSql,
  buildReceivablesAgeingInvoicesSql,
};
