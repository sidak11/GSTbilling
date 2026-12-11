export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const STATE_CODE_REGEX = /^[0-9]{2}$/;
export const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PINCODE_REGEX = /^[0-9]{4,10}$/;
export const HSN_REGEX = /^[0-9]{4,8}$/;
export const ALLOWED_GST_RATES = [0, 5, 12, 18, 28];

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

  const stateCode = form.state_code.trim();
  if (!STATE_CODE_REGEX.test(stateCode)) {
    return 'State code must be exactly 2 digits (e.g. 27).';
  }

  if (!PINCODE_REGEX.test(form.pincode.trim())) {
    return 'Pincode must contain 4 to 10 digits.';
  }

  const gstin = form.gstin.trim().toUpperCase();
  if (gstin && !GSTIN_REGEX.test(gstin)) {
    return 'GSTIN must match the 15-character format (e.g. 27AABCA1234F1Z5).';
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
