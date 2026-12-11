const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Format a Date instance as YYYY-MM-DD in Asia/Kolkata (IST).
 */
const formatDateIST = (date = new Date()) => {
  const parts = istDateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year').value;
  const month = parts.find((p) => p.type === 'month').value;
  const day = parts.find((p) => p.type === 'day').value;
  return `${year}-${month}-${day}`;
};

/**
 * Return today's calendar date in Asia/Kolkata as YYYY-MM-DD.
 */
const todayIST = () => formatDateIST(new Date());

/**
 * Shift a YYYY-MM-DD calendar date by `deltaDays` (e.g. -6 or +15) without UTC/local drift.
 */
const shiftDateString = (dateStr, deltaDays) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
};

/**
 * Compute Indian Financial Year (April-March) string like '2026-27' from a YYYY-MM-DD date.
 */
const getIndianFinancialYear = (dateStr) => {
  const year = Number(String(dateStr).slice(0, 4));
  const month = Number(String(dateStr).slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYearShort}`;
};

module.exports = {
  formatDateIST,
  todayIST,
  shiftDateString,
  getIndianFinancialYear,
};
