const pool = require('../config/db');
const { withUser } = pool;
const { AppError, sendSuccess } = require('../utils/apiResponse');
const {
  requireString,
  optionalString,
  validateRequiredGstin,
  validateGstinStateMatch,
  validateStateCode,
  validatePincode,
  validatePhone,
  validateOptionalEmail,
} = require('../utils/validators');

const PREFIX_REGEX = /^[A-Z0-9-]{1,12}$/;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/;

const parseBusinessSettingsPayload = (body = {}) => {
  const business_name = requireString(body.business_name, 'Business name', 150);
  const gstin = validateRequiredGstin(body.gstin);
  const address = requireString(body.address, 'Address', 255);
  const city = requireString(body.city, 'City', 100);
  const state = requireString(body.state, 'State', 100);

  const rawStateCode =
    body.state_code === null || body.state_code === undefined
      ? ''
      : String(body.state_code).trim();
  const state_code = validateStateCode(rawStateCode || gstin.slice(0, 2));
  validateGstinStateMatch(gstin, state_code);

  const pincode = validatePincode(body.pincode);
  const phone = validatePhone(body.phone);
  const email = validateOptionalEmail(body.email);
  if (!email) {
    throw new AppError('Business email is required', 400);
  }

  const rawPrefix = requireString(body.invoice_prefix, 'Invoice prefix', 12).toUpperCase();
  if (!PREFIX_REGEX.test(rawPrefix)) {
    throw new AppError(
      'Invoice prefix must be 1-12 alphanumeric characters or hyphens (e.g. INV)',
      400,
    );
  }

  const upi_id = optionalString(body.upi_id, 100);
  if (upi_id && !UPI_REGEX.test(upi_id)) {
    throw new AppError('UPI ID must be in valid VPA format (e.g. business@bank)', 400);
  }

  let logo = null;
  if (typeof body.logo === 'string' && body.logo.trim()) {
    const trimmedLogo = body.logo.trim();
    if (trimmedLogo.length > 90000) {
      throw new AppError('Logo must be under 70 KB', 400);
    }
    const isValidDataUri = /^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/i.test(trimmedLogo);
    const isValidUrl = /^https?:\/\/.+/i.test(trimmedLogo);
    if (!isValidDataUri && !isValidUrl) {
      throw new AppError('Logo must be a PNG/JPEG image data URI or HTTP(S) URL', 400);
    }
    logo = trimmedLogo;
  }

  const bank_details = optionalString(body.bank_details, 500);
  const terms_and_conditions = optionalString(body.terms_and_conditions, 2000);

  return {
    business_name,
    gstin,
    address,
    city,
    state,
    state_code,
    pincode,
    phone,
    email,
    invoice_prefix: rawPrefix,
    upi_id,
    logo,
    bank_details,
    terms_and_conditions,
  };
};

/**
 * GET /api/business-settings
 */
const getSettings = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, business_name, gstin, address, city, state, state_code, pincode,
              phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions, updated_at
         FROM business_settings
        ORDER BY id ASC
        LIMIT 1`,
    );
    if (rows.length === 0) {
      throw new AppError('Business settings are not configured', 404);
    }
    return sendSuccess(res, { business: rows[0] }, 'Business settings fetched successfully');
  } catch (err) {
    return next(err);
  }
};

/**
 * PUT /api/business-settings
 * Admin-only endpoint to update seller profile, GSTIN, invoice prefix, UPI ID, logo, bank details & terms.
 */
const updateSettings = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const payload = parseBusinessSettingsPayload(req.body);

    await conn.beginTransaction();
    await withUser(conn, req.user?.user_id);

    const [existingRows] = await conn.query(
      'SELECT id FROM business_settings ORDER BY id ASC LIMIT 1 FOR UPDATE',
    );

    let targetId;
    if (existingRows.length === 0) {
      const [insertRes] = await conn.query(
        `INSERT INTO business_settings
          (business_name, gstin, address, city, state, state_code, pincode, phone, email,
           invoice_prefix, upi_id, logo, bank_details, terms_and_conditions)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payload.business_name,
          payload.gstin,
          payload.address,
          payload.city,
          payload.state,
          payload.state_code,
          payload.pincode,
          payload.phone,
          payload.email,
          payload.invoice_prefix,
          payload.upi_id,
          payload.logo,
          payload.bank_details,
          payload.terms_and_conditions,
        ],
      );
      targetId = insertRes.insertId;
    } else {
      targetId = existingRows[0].id;
      await conn.query(
        `UPDATE business_settings
            SET business_name = ?,
                gstin = ?,
                address = ?,
                city = ?,
                state = ?,
                state_code = ?,
                pincode = ?,
                phone = ?,
                email = ?,
                invoice_prefix = ?,
                upi_id = ?,
                logo = ?,
                bank_details = ?,
                terms_and_conditions = ?
          WHERE id = ?`,
        [
          payload.business_name,
          payload.gstin,
          payload.address,
          payload.city,
          payload.state,
          payload.state_code,
          payload.pincode,
          payload.phone,
          payload.email,
          payload.invoice_prefix,
          payload.upi_id,
          payload.logo,
          payload.bank_details,
          payload.terms_and_conditions,
          targetId,
        ],
      );
    }

    await conn.commit();

    const [updatedRows] = await pool.query(
      `SELECT id, business_name, gstin, address, city, state, state_code, pincode,
              phone, email, invoice_prefix, upi_id, logo, bank_details, terms_and_conditions, updated_at
         FROM business_settings
        WHERE id = ?
        LIMIT 1`,
      [targetId],
    );

    return sendSuccess(
      res,
      { business: updatedRows[0] },
      'Business settings updated successfully',
    );
  } catch (err) {
    await conn.rollback().catch(() => {});
    return next(err);
  } finally {
    await withUser(conn, null).catch(() => {});
    conn.release();
  }
};

module.exports = {
  getSettings,
  updateSettings,
};
