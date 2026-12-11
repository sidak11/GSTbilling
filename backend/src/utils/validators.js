const { AppError } = require('./apiResponse');

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STATE_CODE_REGEX = /^[0-9]{2}$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PINCODE_REGEX = /^[0-9]{4,10}$/;
const HSN_REGEX = /^[0-9]{4,8}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_GST_RATES = [0, 5, 12, 18, 28];

/**
 * Validate a positive integer identifier (e.g. route :id or foreign key).
 */
const validatePositiveId = (value, fieldLabel = 'ID') => {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`Invalid ${fieldLabel}`, 400);
  }
  return num;
};

/**
 * Require a non-empty trimmed string.
 */
const requireString = (value, fieldLabel, maxLength = 255) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new AppError(`${fieldLabel} is required`, 400);
  }
  if (trimmed.length > maxLength) {
    throw new AppError(`${fieldLabel} must be at most ${maxLength} characters`, 400);
  }
  return trimmed;
};

/**
 * Trim optional string; convert empty string or undefined to null.
 */
const optionalString = (value, maxLength = 255) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new AppError(`Field exceeds maximum length of ${maxLength} characters`, 400);
  }
  return trimmed;
};

/**
 * Compute and verify the 15th check character of an Indian GSTIN using the official Mod-36 checksum.
 */
const isValidGstinChecksum = (gstin) => {
  if (!GSTIN_REGEX.test(gstin)) return false;

  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const code = GSTIN_CHARSET.indexOf(gstin[i]);
    if (code === -1) return false;
    const product = code * ((i % 2) + 1);
    sum += Math.floor(product / 36) + (product % 36);
  }

  const expectedCheckChar = GSTIN_CHARSET[(36 - (sum % 36)) % 36];
  return gstin[14] === expectedCheckChar;
};

/**
 * Validate optional 15-character Indian GSTIN (nullable when omitted/empty).
 */
const validateOptionalGstin = (value) => {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toUpperCase();
  if (!normalized) return null;
  if (!GSTIN_REGEX.test(normalized)) {
    throw new AppError(
      'GSTIN must be a valid 15-character format (e.g. 27AABCA1234F1Z9)',
      400,
    );
  }
  if (!isValidGstinChecksum(normalized)) {
    throw new AppError(
      'GSTIN check digit is invalid. Please verify the 15-character GSTIN.',
      400,
    );
  }
  return normalized;
};

/**
 * Validate required 15-character Indian GSTIN (e.g. for business_settings).
 */
const validateRequiredGstin = (value) => {
  const normalized = validateOptionalGstin(value);
  if (!normalized) {
    throw new AppError('GSTIN is required', 400);
  }
  return normalized;
};

/**
 * Verify that when a GSTIN is provided, its first 2 digits match the 2-digit state code.
 */
const validateGstinStateMatch = (gstin, stateCode) => {
  if (!gstin) return;
  const gstinPrefix = String(gstin).trim().toUpperCase().slice(0, 2);
  const normalizedState = String(stateCode || '').trim();
  if (gstinPrefix !== normalizedState) {
    throw new AppError(
      `GSTIN state prefix (${gstinPrefix}) must match state code (${normalizedState})`,
      400,
    );
  }
};

/**
 * Validate optional email address.
 */
const validateOptionalEmail = (value) => {
  const email = optionalString(value, 150);
  if (!email) return null;
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError('Email must be a valid email address', 400);
  }
  return email;
};

/**
 * Validate phone number (7-20 digits/phone characters).
 */
const validatePhone = (value) => {
  const phone = requireString(value, 'Phone number', 20);
  if (!PHONE_REGEX.test(phone)) {
    throw new AppError('Phone number must be 7-20 valid phone characters', 400);
  }
  return phone;
};

/**
 * Validate pincode (4-10 digits).
 */
const validatePincode = (value) => {
  const pincode = requireString(value, 'Pincode', 10);
  if (!PINCODE_REGEX.test(pincode)) {
    throw new AppError('Pincode must contain 4 to 10 digits', 400);
  }
  return pincode;
};

/**
 * Validate HSN/SAC code (4-8 digits).
 */
const validateHsnCode = (value) => {
  const hsn = requireString(value, 'HSN code', 8);
  if (!HSN_REGEX.test(hsn)) {
    throw new AppError('HSN code must be 4 to 8 digits', 400);
  }
  return hsn;
};

/**
 * Validate required 2-digit GST state code.
 */
const validateStateCode = (value) => {
  const normalized = typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
  if (!STATE_CODE_REGEX.test(normalized)) {
    throw new AppError('State code must be exactly 2 digits (e.g. 27)', 400);
  }
  return normalized;
};

/**
 * Validate GST slab rate: must be one of 0, 5, 12, 18, 28.
 */
const validateGstRate = (value) => {
  if (value === null || value === undefined || value === '') {
    throw new AppError('GST rate is required and must be one of 0, 5, 12, 18, 28', 400);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || !ALLOWED_GST_RATES.includes(num)) {
    throw new AppError('GST rate must be one of 0, 5, 12, 18, 28', 400);
  }
  return num;
};

/**
 * Validate a non-negative finite number (for prices).
 */
const validateNonNegativeNumber = (value, fieldLabel, defaultValue = null) => {
  if (value === null || value === undefined || value === '') {
    if (defaultValue !== null) return defaultValue;
    throw new AppError(`${fieldLabel} is required`, 400);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(`${fieldLabel} must be a non-negative number`, 400);
  }
  return Math.round(num * 100) / 100;
};

/**
 * Validate a non-negative integer (for stock_qty and reorder_level).
 */
const validateNonNegativeInteger = (value, fieldLabel, defaultValue = null) => {
  if (value === null || value === undefined || value === '') {
    if (defaultValue !== null) return defaultValue;
    throw new AppError(`${fieldLabel} is required`, 400);
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0) {
    throw new AppError(`${fieldLabel} must be a non-negative whole number`, 400);
  }
  return num;
};

/**
 * Validate YYYY-MM-DD calendar date string.
 */
const validateDateString = (value, fieldLabel = 'date', required = false) => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    if (required) {
      throw new AppError(`${fieldLabel} is required`, 400);
    }
    return null;
  }
  if (!DATE_REGEX.test(trimmed)) {
    throw new AppError(`${fieldLabel} must be in YYYY-MM-DD format`, 400);
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw new AppError(`${fieldLabel} is not a valid calendar date`, 400);
  }
  return trimmed;
};

module.exports = {
  GSTIN_REGEX,
  STATE_CODE_REGEX,
  ALLOWED_GST_RATES,
  isValidGstinChecksum,
  validatePositiveId,
  requireString,
  optionalString,
  validateOptionalGstin,
  validateRequiredGstin,
  validateGstinStateMatch,
  validateOptionalEmail,
  validatePhone,
  validatePincode,
  validateHsnCode,
  validateStateCode,
  validateGstRate,
  validateNonNegativeNumber,
  validateNonNegativeInteger,
  validateDateString,
};
