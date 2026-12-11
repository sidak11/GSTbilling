const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validateDateString } = require('../utils/validators');
const { todayIST } = require('../utils/dateUtils');
const { round2 } = require('../utils/money');
const { sendCsvResponse } = require('../utils/csvExport');
const {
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
} = require('../queries/reports.sql');

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

const parseDateRange = (query = {}) => {
  const rawMonth = typeof query.month === 'string' ? query.month.trim() : '';
  const rawFrom = validateDateString(query.from_date, 'from_date', false);
  const rawTo = validateDateString(query.to_date, 'to_date', false);

  if (rawMonth && !MONTH_REGEX.test(rawMonth)) {
    throw new AppError('month must be in YYYY-MM format', 400);
  }
  if (rawMonth && (rawFrom || rawTo)) {
    throw new AppError('Provide either month or from_date/to_date filters, not both', 400);
  }

  let fromDate = rawFrom;
  let toDate = rawTo;

  if (rawMonth) {
    const [yearStr, monthStr] = rawMonth.split('-');
    const year = Number(yearStr);
    const monthNum = Number(monthStr);
    const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
    fromDate = `${rawMonth}-01`;
    toDate = `${rawMonth}-${String(lastDay).padStart(2, '0')}`;
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError('from_date cannot be later than to_date', 400);
  }

  const params = [];
  if (fromDate) params.push(fromDate);
  if (toDate) params.push(toDate);

  return {
    month: rawMonth || null,
    fromDate,
    toDate,
    hasFromDate: Boolean(fromDate),
    hasToDate: Boolean(toDate),
    params,
  };
};

const parseResponseFormat = (query = {}) => {
  const raw = typeof query.format === 'string' ? query.format.trim().toLowerCase() : '';
  if (!raw || raw === 'json') return 'json';
  if (raw === 'csv') return 'csv';
  throw new AppError('format must be json or csv', 400);
};

const buildReportFilename = (prefix, range) => {
  if (range.month) return `${prefix}-${range.month}.csv`;
  if (range.fromDate || range.toDate) {
    return `${prefix}-${range.fromDate || 'start'}-to-${range.toDate || 'end'}.csv`;
  }
  return `${prefix}.csv`;
};

const sendReport = ({ req, res, rows, csvPrefix, csvColumns, range, message, extraData = {} }) => {
  const format = parseResponseFormat(req.query);
  if (format === 'csv') {
    return sendCsvResponse(res, buildReportFilename(csvPrefix, range), csvColumns, rows);
  }
  return sendSuccess(res, { rows, ...extraData }, message);
};

const sumNumericFields = (rows, fields) => {
  const totals = {};
  for (const field of fields) totals[field] = 0;
  for (const row of rows) {
    for (const field of fields) {
      totals[field] = round2(totals[field] + Number(row[field] || 0));
    }
  }
  return totals;
};

const GST_SUMMARY_CSV_COLS = [
  { key: 'billing_month', label: 'Month' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'total_taxable_value', label: 'Taxable Value' },
  { key: 'total_cgst', label: 'CGST' },
  { key: 'total_sgst', label: 'SGST' },
  { key: 'total_igst', label: 'IGST' },
  { key: 'total_gst_collected', label: 'Total GST' },
  { key: 'gross_revenue', label: 'Gross Revenue' },
  { key: 'total_collected', label: 'Collected' },
  { key: 'total_outstanding', label: 'Outstanding' },
];

const ITC_SUMMARY_CSV_COLS = [
  { key: 'billing_month', label: 'Month' },
  { key: 'purchase_count', label: 'Purchases' },
  { key: 'total_taxable_value', label: 'Taxable Value' },
  { key: 'total_itc_cgst', label: 'ITC CGST' },
  { key: 'total_itc_sgst', label: 'ITC SGST' },
  { key: 'total_itc_igst', label: 'ITC IGST' },
  { key: 'total_itc', label: 'Total ITC' },
  { key: 'total_purchase_value', label: 'Total Purchase Value' },
  { key: 'total_paid', label: 'Total Paid' },
];

const CUSTOMER_SALES_CSV_COLS = [
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'company_name', label: 'Company' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'state', label: 'State' },
  { key: 'state_code', label: 'State Code' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'total_cgst', label: 'CGST' },
  { key: 'total_sgst', label: 'SGST' },
  { key: 'total_igst', label: 'IGST' },
  { key: 'total_gst', label: 'Total GST' },
  { key: 'total_billed', label: 'Total Billed' },
  { key: 'total_paid', label: 'Paid' },
  { key: 'outstanding_balance', label: 'Outstanding' },
];

const PRODUCT_SALES_CSV_COLS = [
  { key: 'sku', label: 'SKU' },
  { key: 'product_name', label: 'Product Name' },
  { key: 'category_name', label: 'Category' },
  { key: 'hsn_code', label: 'HSN Code' },
  { key: 'gst_rate', label: 'GST %' },
  { key: 'units_sold', label: 'Units Sold' },
  { key: 'taxable_sales', label: 'Taxable Sales' },
  { key: 'total_gst', label: 'Total GST' },
  { key: 'total_revenue', label: 'Total Revenue' },
  { key: 'current_stock', label: 'Current Stock' },
];

const GSTR1_B2B_CSV_COLS = [
  { key: 'gstin', label: 'Customer GSTIN' },
  { key: 'company_name', label: 'Company / Trade Name' },
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'invoice_number', label: 'Invoice Number' },
  { key: 'invoice_date', label: 'Invoice Date' },
  { key: 'place_of_supply', label: 'Place of Supply' },
  { key: 'supply_type', label: 'Supply Type' },
  { key: 'gst_rate', label: 'GST Rate %' },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'cgst_amount', label: 'CGST' },
  { key: 'sgst_amount', label: 'SGST' },
  { key: 'igst_amount', label: 'IGST' },
  { key: 'total_tax', label: 'Total Tax' },
  { key: 'rate_invoice_value', label: 'Rate-wise Total' },
  { key: 'invoice_value', label: 'Invoice Value' },
];

const GSTR1_B2C_CSV_COLS = [
  { key: 'place_of_supply', label: 'Place of Supply' },
  { key: 'state_code', label: 'State Code' },
  { key: 'state', label: 'State' },
  { key: 'supply_type', label: 'Supply Type' },
  { key: 'gst_rate', label: 'GST Rate %' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'cgst_amount', label: 'CGST' },
  { key: 'sgst_amount', label: 'SGST' },
  { key: 'igst_amount', label: 'IGST' },
  { key: 'total_tax', label: 'Total Tax' },
  { key: 'total_value', label: 'Total Value' },
];

const HSN_SUMMARY_CSV_COLS = [
  { key: 'hsn_code', label: 'HSN Code' },
  { key: 'description', label: 'Description' },
  { key: 'uqc_unit', label: 'UQC' },
  { key: 'gst_rate', label: 'GST Rate %' },
  { key: 'total_quantity', label: 'Total Quantity' },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'cgst_amount', label: 'CGST' },
  { key: 'sgst_amount', label: 'SGST' },
  { key: 'igst_amount', label: 'IGST' },
  { key: 'total_tax', label: 'Total Tax' },
  { key: 'total_value', label: 'Total Value' },
];

const CREDIT_NOTES_CSV_COLS = [
  { key: 'credit_note_number', label: 'Credit Note No' },
  { key: 'note_date', label: 'Note Date' },
  { key: 'invoice_number', label: 'Original Invoice No' },
  { key: 'invoice_date', label: 'Original Invoice Date' },
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'gstin', label: 'Customer GSTIN' },
  { key: 'place_of_supply', label: 'Place of Supply' },
  { key: 'supply_type', label: 'Supply Type' },
  { key: 'reason', label: 'Reason' },
  { key: 'subtotal', label: 'Taxable Value' },
  { key: 'cgst_amount', label: 'CGST' },
  { key: 'sgst_amount', label: 'SGST' },
  { key: 'igst_amount', label: 'IGST' },
  { key: 'total_tax', label: 'Total Tax' },
  { key: 'total_amount', label: 'Credit Note Value' },
  { key: 'created_by_name', label: 'Issued By' },
];

const GSTR3B_CSV_COLS = [
  { key: 'billing_month', label: 'Month' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'credit_note_count', label: 'Credit Notes' },
  { key: 'purchase_count', label: 'Purchases' },
  { key: 'gross_outward_taxable', label: 'Gross Outward Taxable' },
  { key: 'credit_note_taxable', label: 'Credit Notes Taxable' },
  { key: 'net_outward_taxable', label: 'Net Outward Taxable' },
  { key: 'output_cgst', label: 'Output CGST' },
  { key: 'output_sgst', label: 'Output SGST' },
  { key: 'output_igst', label: 'Output IGST' },
  { key: 'total_output_tax', label: 'Total Output Tax' },
  { key: 'inward_taxable', label: 'Inward Taxable' },
  { key: 'itc_cgst', label: 'ITC CGST' },
  { key: 'itc_sgst', label: 'ITC SGST' },
  { key: 'itc_igst', label: 'ITC IGST' },
  { key: 'total_itc', label: 'Total ITC' },
  { key: 'net_cgst_payable', label: 'Net CGST Payable' },
  { key: 'net_sgst_payable', label: 'Net SGST Payable' },
  { key: 'net_igst_payable', label: 'Net IGST Payable' },
  { key: 'total_net_tax_payable', label: 'Net GST Payable' },
];

const AGEING_CSV_COLS = [
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'company_name', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'open_invoices', label: 'Open Invoices' },
  { key: 'max_days_overdue', label: 'Max Days Overdue' },
  { key: 'bucket_0_30', label: '0-30 Days' },
  { key: 'bucket_31_60', label: '31-60 Days' },
  { key: 'bucket_61_90', label: '61-90 Days' },
  { key: 'bucket_90_plus', label: '90+ Days' },
  { key: 'total_outstanding', label: 'Total Outstanding' },
];

/**
 * GET /api/reports/dashboard
 * Returns KPI metrics and chart datasets (monthly sales line chart + top 5 products bar chart).
 */
const getDashboardSummary = async (req, res, next) => {
  try {
    const [
      [todayRows],
      [monthRows],
      [outstandingRows],
      [lowStockRows],
      [monthlySales],
      [topProducts],
    ] = await Promise.all([
      pool.query(DASHBOARD_TODAY_SALES_SQL),
      pool.query(DASHBOARD_MONTH_SALES_SQL),
      pool.query(DASHBOARD_TOTAL_OUTSTANDING_SQL),
      pool.query(DASHBOARD_LOW_STOCK_COUNT_SQL),
      pool.query(DASHBOARD_MONTHLY_SALES_SQL),
      pool.query(DASHBOARD_TOP_PRODUCTS_SQL),
    ]);

    return sendSuccess(
      res,
      {
        kpis: {
          today_sales: Number(todayRows[0]?.today_sales || 0),
          today_invoices: Number(todayRows[0]?.today_invoices || 0),
          month_sales: Number(monthRows[0]?.month_sales || 0),
          month_invoices: Number(monthRows[0]?.month_invoices || 0),
          total_outstanding: Number(outstandingRows[0]?.total_outstanding || 0),
          open_invoices: Number(outstandingRows[0]?.open_invoices || 0),
          low_stock_count: Number(lowStockRows[0]?.low_stock_count || 0),
        },
        monthly_sales: monthlySales.map((r) => ({
          ...r,
          invoice_count: Number(r.invoice_count),
          total_taxable_value: Number(r.total_taxable_value),
          total_gst_collected: Number(r.total_gst_collected),
          gross_revenue: Number(r.gross_revenue),
          total_collected: Number(r.total_collected),
        })),
        top_products: topProducts.map((p) => ({
          ...p,
          units_sold: Number(p.units_sold),
          total_revenue: Number(p.total_revenue),
        })),
      },
      'Dashboard analytics fetched successfully',
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/gst-summary
 * Monthly GST summary queried from v_monthly_gst with optional month or date range filter.
 */
const getMonthlyGstReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildMonthlyGstReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'monthly-gst-summary',
      csvColumns: GST_SUMMARY_CSV_COLS,
      range,
      message: 'Monthly GST report fetched successfully',
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/itc-summary
 * Monthly Input Tax Credit (ITC) summary queried from v_input_tax_credit.
 */
const getItcReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildItcReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'itc-summary',
      csvColumns: ITC_SUMMARY_CSV_COLS,
      range,
      message: 'Input Tax Credit summary fetched successfully',
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/customer-sales
 * Customer-wise sales report with optional month or date range filter.
 */
const getCustomerSalesReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildCustomerSalesReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'customer-wise-sales',
      csvColumns: CUSTOMER_SALES_CSV_COLS,
      range,
      message: 'Customer-wise sales report fetched successfully',
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/product-sales
 * Product-wise sales report with optional month or date range filter.
 */
const getProductSalesReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildProductSalesReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'product-wise-sales',
      csvColumns: PRODUCT_SALES_CSV_COLS,
      range,
      message: 'Product-wise sales report fetched successfully',
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/gstr1-b2b
 * GSTR-1 B2B outward supplies to GSTIN-registered customers (rate-wise per invoice).
 */
const getGstr1B2bReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildGstr1B2bReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    const summary = sumNumericFields(rows, [
      'taxable_value',
      'cgst_amount',
      'sgst_amount',
      'igst_amount',
      'total_tax',
      'rate_invoice_value',
    ]);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'gstr1-b2b',
      csvColumns: GSTR1_B2B_CSV_COLS,
      range,
      message: 'GSTR-1 B2B report fetched successfully',
      extraData: { summary },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/gstr1-b2c
 * GSTR-1 B2C outward supplies to unregistered customers grouped by state and rate.
 */
const getGstr1B2cReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildGstr1B2cReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    const summary = sumNumericFields(rows, [
      'invoice_count',
      'taxable_value',
      'cgst_amount',
      'sgst_amount',
      'igst_amount',
      'total_tax',
      'total_value',
    ]);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'gstr1-b2c',
      csvColumns: GSTR1_B2C_CSV_COLS,
      range,
      message: 'GSTR-1 B2C report fetched successfully',
      extraData: { summary },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/hsn-summary
 * GSTR-1 HSN/SAC summary grouped by HSN code, UQC unit, and GST rate.
 */
const getHsnSummaryReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildHsnSummaryReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    const summary = sumNumericFields(rows, [
      'total_quantity',
      'taxable_value',
      'cgst_amount',
      'sgst_amount',
      'igst_amount',
      'total_tax',
      'total_value',
    ]);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'hsn-summary',
      csvColumns: HSN_SUMMARY_CSV_COLS,
      range,
      message: 'HSN summary report fetched successfully',
      extraData: { summary },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/credit-notes
 * Credit notes register with customer GSTIN, linked invoice, and tax breakdown.
 */
const getCreditNotesReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildCreditNotesRegisterSql(range);
    const [rows] = await pool.query(sql, range.params);
    const summary = sumNumericFields(rows, [
      'subtotal',
      'cgst_amount',
      'sgst_amount',
      'igst_amount',
      'total_tax',
      'total_amount',
    ]);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'credit-notes-register',
      csvColumns: CREDIT_NOTES_CSV_COLS,
      range,
      message: 'Credit notes register fetched successfully',
      extraData: { summary },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/gstr3b-summary
 * GSTR-3B monthly summary: outward supplies minus credit notes, ITC from purchases,
 * and net GST payable per CGST / SGST / IGST.
 */
const getGstr3bSummaryReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildGstr3bSummaryReportSql(range);
    // The 3 UNION ALL legs (invoices, credit_notes, purchases) each take the same date params
    const queryParams = [...range.params, ...range.params, ...range.params];
    const [rows] = await pool.query(sql, queryParams);
    const summary = sumNumericFields(rows, [
      'invoice_count',
      'credit_note_count',
      'purchase_count',
      'gross_outward_taxable',
      'credit_note_taxable',
      'net_outward_taxable',
      'gross_output_cgst',
      'credit_note_cgst',
      'output_cgst',
      'gross_output_sgst',
      'credit_note_sgst',
      'output_sgst',
      'gross_output_igst',
      'credit_note_igst',
      'output_igst',
      'total_output_tax',
      'inward_taxable',
      'itc_cgst',
      'itc_sgst',
      'itc_igst',
      'total_itc',
      'net_cgst_payable',
      'net_sgst_payable',
      'net_igst_payable',
      'total_net_tax_payable',
    ]);
    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'gstr3b-summary',
      csvColumns: GSTR3B_CSV_COLS,
      range,
      message: 'GSTR-3B summary report fetched successfully',
      extraData: { summary },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/receivables-ageing
 * Customer-wise receivables ageing grouped into 0-30, 31-60, 61-90, and 90+ days overdue.
 */
const getReceivablesAgeingReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const asOfDate = range.toDate || todayIST();

    const customerSql = buildReceivablesAgeingSql(range);
    const invoiceSql = buildReceivablesAgeingInvoicesSql(range);

    const [[rows], [invoices]] = await Promise.all([
      pool.query(customerSql, [asOfDate, ...range.params]),
      pool.query(invoiceSql, [asOfDate, asOfDate, asOfDate, asOfDate, ...range.params]),
    ]);

    const summary = sumNumericFields(rows, [
      'open_invoices',
      'bucket_0_30',
      'bucket_31_60',
      'bucket_61_90',
      'bucket_90_plus',
      'total_outstanding',
    ]);

    return sendReport({
      req,
      res,
      rows,
      csvPrefix: 'receivables-ageing',
      csvColumns: AGEING_CSV_COLS,
      range,
      message: 'Receivables ageing report fetched successfully',
      extraData: {
        as_of_date: asOfDate,
        summary,
        invoices,
      },
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getDashboardSummary,
  getMonthlyGstReport,
  getItcReport,
  getCustomerSalesReport,
  getProductSalesReport,
  getGstr1B2bReport,
  getGstr1B2cReport,
  getHsnSummaryReport,
  getCreditNotesReport,
  getGstr3bSummaryReport,
  getReceivablesAgeingReport,
};
