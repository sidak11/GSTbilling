const escapeCsvCell = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Guard against spreadsheet formula injection on string values
  if (/^[=+\-@\t\r]/.test(str) && Number.isNaN(Number(str))) {
    str = `'${str}`;
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/**
 * Export an array of row objects into a downloadable CSV file.
 * columns: [{ key: string, label: string }]
 */
export const exportToCsv = (filename, columns, rows) => {
  const header = columns.map((col) => escapeCsvCell(col.label)).join(',');
  const body = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col.key])).join(','),
  );

  const csvContent = `\uFEFF${[header, ...body].join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};
