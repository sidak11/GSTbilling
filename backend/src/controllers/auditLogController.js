const pool = require('../config/db');
const { AppError, sendSuccess } = require('../utils/apiResponse');
const { validatePositiveId, validateDateString } = require('../utils/validators');
const { parsePaginationAndSort, buildPaginationMeta } = require('../utils/pagination');

const parseJsonColumn = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
};

/**
 * GET /api/audit-logs
 * Admin-only audit trail listing with table_name, record_id, user, action, date range & pagination.
 */
const listAuditLogs = async (req, res, next) => {
  try {
    const tableName =
      typeof req.query.table_name === 'string' ? req.query.table_name.trim().slice(0, 50) : '';
    const rawRecordId = req.query.record_id;
    const recordId =
      rawRecordId !== undefined && rawRecordId !== ''
        ? validatePositiveId(rawRecordId, 'record_id')
        : null;
    const userFilter =
      typeof req.query.user === 'string' ? req.query.user.trim().slice(0, 100) : '';
    const action =
      typeof req.query.action === 'string' ? req.query.action.trim().toUpperCase() : '';
    const fromDate = validateDateString(req.query.from_date || req.query.from, 'from_date', false);
    const toDate = validateDateString(req.query.to_date || req.query.to, 'to_date', false);

    if (action && !['INSERT', 'UPDATE', 'DELETE'].includes(action)) {
      throw new AppError("action must be 'INSERT', 'UPDATE', or 'DELETE'", 400);
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new AppError('from_date cannot be later than to_date', 400);
    }

    const { page, limit, offset, orderByClause } = parsePaginationAndSort(req.query, {
      sortColumns: {
        id: 'a.id',
        changed_at: 'a.changed_at',
        table_name: 'a.table_name',
        action: 'a.action',
      },
      defaultSortKey: 'id',
      defaultOrder: 'DESC',
      tiebreakerExpr: 'a.id',
    });

    const conditions = [];
    const params = [];

    if (tableName) {
      conditions.push('a.table_name = ?');
      params.push(tableName);
    }
    if (recordId) {
      conditions.push('a.record_id = ?');
      params.push(recordId);
    }
    if (action) {
      conditions.push('a.action = ?');
      params.push(action);
    }
    if (userFilter) {
      if (/^[0-9]+$/.test(userFilter)) {
        conditions.push('a.changed_by = ?');
        params.push(Number(userFilter));
      } else {
        const like = `%${userFilter}%`;
        conditions.push('(u.username LIKE ? OR u.full_name LIKE ?)');
        params.push(like, like);
      }
    }
    if (fromDate) {
      conditions.push('a.changed_at >= ?');
      params.push(`${fromDate} 00:00:00`);
    }
    if (toDate) {
      conditions.push('a.changed_at <= ?');
      params.push(`${toDate} 23:59:59`);
    }

    const whereClause = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const countSql = `
      SELECT COUNT(*) AS total
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.changed_by
        ${whereClause}
    `;
    const dataSql = `
      SELECT a.id,
             a.table_name,
             a.record_id,
             a.action,
             a.old_values,
             a.new_values,
             a.changed_by,
             u.username AS changed_by_username,
             u.full_name AS changed_by_name,
             a.changed_at
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.changed_by
        ${whereClause}
        ${orderByClause}
       LIMIT ? OFFSET ?
    `;

    const [[countRows], [rows]] = await Promise.all([
      pool.query(countSql, params),
      pool.query(dataSql, [...params, limit, offset]),
    ]);

    const auditLogs = rows.map((row) => ({
      ...row,
      old_values: parseJsonColumn(row.old_values),
      new_values: parseJsonColumn(row.new_values),
    }));

    const pagination = buildPaginationMeta({ page, limit, total: countRows[0]?.total });
    return sendSuccess(res, { audit_logs: auditLogs, pagination }, 'Audit logs fetched successfully');
  } catch (err) {
    return next(err);
  }
};

module.exports = { listAuditLogs };
