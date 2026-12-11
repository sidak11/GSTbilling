const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validateDateString } = require('../utils/validators');
const {
  DASHBOARD_TODAY_SALES_SQL,
  DASHBOARD_MONTH_SALES_SQL,
  DASHBOARD_TOTAL_OUTSTANDING_SQL,
  DASHBOARD_LOW_STOCK_COUNT_SQL,
  DASHBOARD_MONTHLY_SALES_SQL,
  DASHBOARD_TOP_PRODUCTS_SQL,
  buildMonthlyGstReportSql,
  buildCustomerSalesReportSql,
  buildProductSalesReportSql,
} = require('../queries/reports.sql');

const parseDateRange = (query = {}) => {
  const fromDate = validateDateString(query.from_date, 'from_date', false);
  const toDate = validateDateString(query.to_date, 'to_date', false);

  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError('from_date cannot be later than to_date', 400);
  }

  const params = [];
  if (fromDate) params.push(fromDate);
  if (toDate) params.push(toDate);

  return {
    hasFromDate: Boolean(fromDate),
    hasToDate: Boolean(toDate),
    params,
  };
};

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
 * Monthly GST summary queried from v_monthly_gst with optional date range filter.
 */
const getMonthlyGstReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildMonthlyGstReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendSuccess(res, { rows }, 'Monthly GST report fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/customer-sales
 * Customer-wise sales report with optional date range filter.
 */
const getCustomerSalesReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildCustomerSalesReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendSuccess(res, { rows }, 'Customer-wise sales report fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/reports/product-sales
 * Product-wise sales report with optional date range filter.
 */
const getProductSalesReport = async (req, res, next) => {
  try {
    const range = parseDateRange(req.query);
    const sql = buildProductSalesReportSql(range);
    const [rows] = await pool.query(sql, range.params);
    return sendSuccess(res, { rows }, 'Product-wise sales report fetched successfully');
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getDashboardSummary,
  getMonthlyGstReport,
  getCustomerSalesReport,
  getProductSalesReport,
};
