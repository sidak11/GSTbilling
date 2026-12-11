const { AppError } = require('./apiResponse');

/**
 * Parse and validate ?page=&limit=&sort_by=&order= against a per-endpoint column whitelist.
 */
const parsePaginationAndSort = (
  query = {},
  {
    sortColumns = {},
    defaultSortKey,
    defaultOrder = 'DESC',
    defaultLimit = 20,
    maxLimit = 100,
    tiebreakerExpr = null,
  } = {},
) => {
  const rawPage = query.page !== undefined && query.page !== '' ? Number(query.page) : 1;
  const rawLimit =
    query.limit !== undefined && query.limit !== '' ? Number(query.limit) : defaultLimit;

  if (!Number.isInteger(rawPage) || rawPage < 1) {
    throw new AppError('page must be a positive whole number', 400);
  }
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > maxLimit) {
    throw new AppError(`limit must be a whole number between 1 and ${maxLimit}`, 400);
  }

  const rawSortBy = typeof query.sort_by === 'string' ? query.sort_by.trim() : '';
  const sortKey = rawSortBy || defaultSortKey;
  const sortExpr = sortColumns[sortKey];
  if (!sortExpr) {
    throw new AppError(
      `Invalid sort_by parameter. Allowed: ${Object.keys(sortColumns).join(', ')}`,
      400,
    );
  }

  const rawOrder = typeof query.order === 'string' ? query.order.trim().toUpperCase() : '';
  const sortOrder = rawOrder || defaultOrder;
  if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
    throw new AppError("order must be 'ASC' or 'DESC'", 400);
  }

  const tiebreaker =
    tiebreakerExpr && tiebreakerExpr !== sortExpr ? `, ${tiebreakerExpr} ${sortOrder}` : '';

  return {
    page: rawPage,
    limit: rawLimit,
    offset: (rawPage - 1) * rawLimit,
    orderByClause: `ORDER BY ${sortExpr} ${sortOrder}${tiebreaker}`,
  };
};

const buildPaginationMeta = ({ page, limit, total }) => {
  const totalCount = Number(total || 0);
  return {
    page,
    limit,
    total: totalCount,
    total_pages: Math.max(1, Math.ceil(totalCount / limit)),
  };
};

module.exports = {
  parsePaginationAndSort,
  buildPaginationMeta,
};
