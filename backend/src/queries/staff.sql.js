/**
 * ============================================================================
 * GST Billing & Inventory Management System - Staff Management SQL Queries
 * Dedicated query module for viva presentation and parameterized execution.
 * ============================================================================
 */

/**
 * 1. Staff summary list from v_staff_summary with optional search and active/inactive filter
 */
const buildStaffListSql = ({ hasSearch, hasStatus }) => {
  const conditions = [];
  if (hasSearch) {
    conditions.push('(full_name LIKE ? OR username LIKE ? OR phone LIKE ?)');
  }
  if (hasStatus) {
    conditions.push('is_active = ?');
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return `
    SELECT user_id,
           full_name,
           username,
           phone,
           email,
           is_active,
           created_at,
           created_by,
           total_invoices,
           total_sales,
           last_sale_date
      FROM v_staff_summary
      ${whereClause}
     ORDER BY total_sales DESC, user_id ASC
  `;
};

/**
 * 2. Single staff profile from v_staff_summary
 */
const STAFF_PROFILE_SQL = `
  SELECT user_id,
         full_name,
         username,
         phone,
         email,
         is_active,
         created_at,
         created_by,
         total_invoices,
         total_sales,
         last_sale_date
    FROM v_staff_summary
   WHERE user_id = ?
   LIMIT 1
`;

/**
 * 3. Staff invoice stats (total invoices, total sales, average invoice value, excluding CANCELLED)
 */
const STAFF_STATS_SQL = `
  SELECT COUNT(*) AS total_invoices,
         COALESCE(ROUND(SUM(total_amount), 2), 0.00) AS total_sales,
         COALESCE(ROUND(AVG(total_amount), 2), 0.00) AS average_invoice_value
    FROM invoices
   WHERE created_by = ?
     AND status <> 'CANCELLED'
`;

/**
 * 4. Top 3 customers served by a specific staff member (excludes CANCELLED invoices)
 */
const STAFF_TOP_CUSTOMERS_SQL = `
  SELECT c.id AS customer_id,
         c.name AS customer_name,
         COALESCE(c.company_name, 'Individual (B2C)') AS company_name,
         COUNT(i.id) AS invoice_count,
         ROUND(SUM(i.total_amount), 2) AS total_spent
    FROM invoices i
    INNER JOIN customers c ON c.id = i.customer_id
   WHERE i.created_by = ?
     AND i.status <> 'CANCELLED'
   GROUP BY c.id, c.name, c.company_name
   ORDER BY total_spent DESC
   LIMIT 3
`;

/**
 * 5. Top 3 products sold by a specific staff member (excludes CANCELLED invoices)
 */
const STAFF_TOP_PRODUCTS_SQL = `
  SELECT p.id AS product_id,
         p.sku,
         p.name AS product_name,
         SUM(ii.quantity) AS units_sold,
         ROUND(SUM(ii.line_total), 2) AS total_revenue
    FROM invoice_items ii
    INNER JOIN invoices i ON i.id = ii.invoice_id
    INNER JOIN products p ON p.id = ii.product_id
   WHERE i.created_by = ?
     AND i.status <> 'CANCELLED'
   GROUP BY p.id, p.sku, p.name
   ORDER BY total_revenue DESC
   LIMIT 3
`;

/**
 * 6. Paginated invoice IDs + total count from v_staff_sales_log
 */
const buildStaffSalesWhere = ({ staffId, customerId, fromDate, toDate, status }) => {
  const conditions = [];
  const params = [];

  if (staffId) {
    conditions.push('user_id = ?');
    params.push(staffId);
  }
  if (customerId) {
    conditions.push('customer_id = ?');
    params.push(customerId);
  }
  if (fromDate) {
    conditions.push('invoice_date >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('invoice_date <= ?');
    params.push(toDate);
  }
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }

  return {
    whereClause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
};

const buildStaffSalesCountSql = (whereClause) => `
  SELECT COUNT(DISTINCT invoice_id) AS total
    FROM v_staff_sales_log
    ${whereClause}
`;

const buildStaffSalesInvoiceIdsSql = (whereClause) => `
  SELECT invoice_id
    FROM v_staff_sales_log
    ${whereClause}
   GROUP BY invoice_id, invoice_date
   ORDER BY invoice_date DESC, invoice_id DESC
   LIMIT ? OFFSET ?
`;

const buildStaffSalesItemsByInvoiceIdsSql = (placeholders) => `
  SELECT invoice_id,
         invoice_no,
         invoice_date,
         status,
         user_id,
         staff_full_name,
         customer_id,
         customer_name,
         product_name,
         quantity,
         line_total,
         grand_total
    FROM v_staff_sales_log
   WHERE invoice_id IN (${placeholders})
   ORDER BY invoice_date DESC, invoice_id DESC, product_name ASC
`;

const buildStaffSalesExportSql = (whereClause) => `
  SELECT invoice_id,
         invoice_no,
         invoice_date,
         status,
         user_id,
         staff_full_name,
         customer_id,
         customer_name,
         product_name,
         quantity,
         line_total,
         grand_total
    FROM v_staff_sales_log
    ${whereClause}
   ORDER BY invoice_date DESC, invoice_id DESC, product_name ASC
`;

/**
 * 7. Staff performance chart query (LEFT JOIN so zero-sales cashiers appear for any period)
 */
const buildStaffPerformanceSql = ({ hasFromDate, hasToDate }) => {
  const joinDateConditions = [];
  if (hasFromDate) joinDateConditions.push('i.invoice_date >= ?');
  if (hasToDate) joinDateConditions.push('i.invoice_date <= ?');

  const extraDateFilter =
    joinDateConditions.length > 0 ? `AND ${joinDateConditions.join(' AND ')}` : '';

  return `
    SELECT u.id AS user_id,
           u.full_name,
           u.username,
           u.is_active,
           COUNT(i.id) AS total_invoices,
           COALESCE(ROUND(SUM(i.total_amount), 2), 0.00) AS total_sales
      FROM users u
      LEFT JOIN invoices i
             ON i.created_by = u.id
            AND i.status <> 'CANCELLED'
            ${extraDateFilter}
     WHERE u.role = 'cashier'
     GROUP BY u.id, u.full_name, u.username, u.is_active
     ORDER BY total_sales DESC, u.full_name ASC
  `;
};

module.exports = {
  buildStaffListSql,
  STAFF_PROFILE_SQL,
  STAFF_STATS_SQL,
  STAFF_TOP_CUSTOMERS_SQL,
  STAFF_TOP_PRODUCTS_SQL,
  buildStaffSalesWhere,
  buildStaffSalesCountSql,
  buildStaffSalesInvoiceIdsSql,
  buildStaffSalesItemsByInvoiceIdsSql,
  buildStaffSalesExportSql,
  buildStaffPerformanceSql,
};
