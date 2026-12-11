/**
 * Escape a single CSV cell while guarding against spreadsheet formula injection
 * (cells starting with =, +, -, @, tab, or carriage return that are not plain numbers).
 */
const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value);

  if (/^[=+\-@\t\r]/.test(str) && (str.trim() === '' || Number.isNaN(Number(str)))) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Convert an array of row objects into an Excel-friendly UTF-8 BOM CSV string.
 * columns: [{ key: string, label: string }]
 */
const buildCsvWithBom = (columns, rows) => {
  const header = columns.map((col) => escapeCsvCell(col.label)).join(',');
  const body = (rows || []).map((row) =>
    columns.map((col) => escapeCsvCell(row[col.key])).join(','),
  );
  return `\uFEFF${[header, ...body].join('\r\n')}`;
};

/**
 * Send a downloadable UTF-8 BOM CSV response.
 */
const sendCsvResponse = (res, filename, columns, rows) => {
  const safeName = String(filename || 'report.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
  const csvContent = buildCsvWithBom(columns, rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  return res.status(200).send(csvContent);
};

module.exports = {
  escapeCsvCell,
  buildCsvWithBom,
  sendCsvResponse,
};
