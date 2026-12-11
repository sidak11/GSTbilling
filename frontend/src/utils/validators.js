export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const STATE_CODE_REGEX = /^[0-9]{2}$/;
export const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PINCODE_REGEX = /^[0-9]{4,10}$/;
export const HSN_REGEX = /^[0-9]{4,8}$/;
export const ALLOWED_GST_RATES = [0, 5, 12, 18, 28];

export const isValidGstinChecksum = (gstin) => {
  const normalized = String(gstin || '').trim().toUpperCase();
  if (!GSTIN_REGEX.test(normalized)) return false;

  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const code = GSTIN_CHARSET.indexOf(normalized[i]);
    if (code === -1) return false;
    const product = code * ((i % 2) + 1);
    sum += Math.floor(product / 36) + (product % 36);
  }

  const expectedCheckChar = GSTIN_CHARSET[(36 - (sum % 36)) % 36];
  return normalized[14] === expectedCheckChar;
};

export const validateGstinField = (value) => {
  const gstin = String(value || '').trim().toUpperCase();
  if (!gstin) return '';
  if (!GSTIN_REGEX.test(gstin)) {
    return 'GSTIN must match the 15-character format (e.g. 27AABCA1234F1Z9).';
  }
  if (!isValidGstinChecksum(gstin)) {
    return 'GSTIN check digit is invalid. Please verify the 15-character GSTIN.';
  }
  return '';
};

export const validateGstinStateMatch = (gstin, stateCode) => {
  const normalizedGstin = String(gstin || '').trim().toUpperCase();
  const normalizedState = String(stateCode || '').trim();
  if (!normalizedGstin || !normalizedState) return '';
  const gstinPrefix = normalizedGstin.slice(0, 2);
  if (gstinPrefix !== normalizedState) {
    return `GSTIN state prefix (${gstinPrefix}) must match state code (${normalizedState}).`;
  }
  return '';
};

export const validateCustomerForm = (form) => {
  if (!form.name.trim()) return 'Customer name is required.';
  if (!PHONE_REGEX.test(form.phone.trim())) {
    return 'Phone number must be 7-20 valid phone characters.';
  }
  if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) {
    return 'Please enter a valid email address.';
  }
  if (!form.address.trim()) return 'Address is required.';
  if (!form.city.trim()) return 'City is required.';
  if (!form.state.trim()) return 'State is required.';

  const gstin = form.gstin.trim().toUpperCase();
  const gstinError = validateGstinField(gstin);
  if (gstinError) return gstinError;

  const rawStateCode = form.state_code.trim();
  const stateCode = !rawStateCode && gstin ? gstin.slice(0, 2) : rawStateCode;
  if (!STATE_CODE_REGEX.test(stateCode)) {
    return 'State code must be exactly 2 digits (e.g. 27).';
  }

  const stateMatchError = validateGstinStateMatch(gstin, stateCode);
  if (stateMatchError) return stateMatchError;

  if (!PINCODE_REGEX.test(form.pincode.trim())) {
    return 'Pincode must contain 4 to 10 digits.';
  }

  return '';
};

export const validateCategoryForm = (form) => {
  if (!form.name.trim()) return 'Category name is required.';
  return '';
};

export const validateProductForm = (form) => {
  if (!form.category_id) return 'Please select a category.';
  if (!form.sku.trim()) return 'SKU is required.';
  if (!form.name.trim()) return 'Product name is required.';
  if (!HSN_REGEX.test(form.hsn_code.trim())) {
    return 'HSN code must be 4 to 8 digits.';
  }
  if (!form.unit.trim()) return 'Unit is required.';

  const purchasePrice = form.purchase_price === '' ? 0 : Number(form.purchase_price);
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    return 'Purchase price must be a non-negative number.';
  }

  const sellingPrice = Number(form.selling_price);
  if (form.selling_price === '' || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
    return 'Selling price must be a non-negative number.';
  }

  const gstRate = Number(form.gst_rate);
  if (!ALLOWED_GST_RATES.includes(gstRate)) {
    return 'GST rate must be one of 0, 5, 12, 18, or 28.';
  }

  const stockQty = Number(form.stock_qty);
  if (form.stock_qty === '' || !Number.isInteger(stockQty) || stockQty < 0) {
    return 'Stock quantity must be a non-negative whole number.';
  }

  const reorderLevel = form.reorder_level === '' ? 10 : Number(form.reorder_level);
  if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
    return 'Reorder level must be a non-negative whole number.';
  }

  return '';
};
