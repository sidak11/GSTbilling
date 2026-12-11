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

module.exports = {
  DASHBOARD_TODAY_SALES_SQL,
  DASHBOARD_MONTH_SALES_SQL,
  DASHBOARD_TOTAL_OUTSTANDING_SQL,
  DASHBOARD_LOW_STOCK_COUNT_SQL,
  DASHBOARD_MONTHLY_SALES_SQL,
  DASHBOARD_TOP_PRODUCTS_SQL,
  buildMonthlyGstReportSql,
  buildCustomerSalesReportSql,
  buildProductSalesReportSql,
};
