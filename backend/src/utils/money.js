/**
 * Round a numeric value to 2 decimal places (paise precision).
 */
const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

module.exports = { round2 };
