import { useEffect, useState } from 'react';
import api from '../api/axios';
import {
  EMAIL_REGEX,
  PHONE_REGEX,
  PINCODE_REGEX,
  STATE_CODE_REGEX,
  validateGstinField,
  validateGstinStateMatch,
} from '../utils/validators';

const INITIAL_FORM = {
  business_name: '',
  gstin: '',
  address: '',
  city: '',
  state: '',
  state_code: '',
  pincode: '',
  phone: '',
  email: '',
  invoice_prefix: 'INV',
  upi_id: '',
  logo: '',
  bank_details: '',
  terms_and_conditions: '',
};

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/;
const PREFIX_REGEX = /^[A-Z0-9-]{1,12}$/;

const BusinessSettingsPage = () => {
  const [form, setForm] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/business-settings')
      .then((res) => {
        if (!active) return;
        const b = res.data?.data?.business || {};
        setForm({
          business_name: b.business_name || '',
          gstin: b.gstin || '',
          address: b.address || '',
          city: b.city || '',
          state: b.state || '',
          state_code: b.state_code || '',
          pincode: b.pincode || '',
          phone: b.phone || '',
          email: b.email || '',
          invoice_prefix: b.invoice_prefix || 'INV',
          upi_id: b.upi_id || '',
          logo: b.logo || '',
          bank_details: b.bank_details || '',
          terms_and_conditions: b.terms_and_conditions || '',
        });
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load business settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const gstinInlineError = form.gstin.trim()
    ? validateGstinField(form.gstin) ||
      validateGstinStateMatch(form.gstin, form.state_code)
    : '';

  const handleFieldChange = (field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'gstin') {
        const clean = value.toUpperCase();
        next.gstin = clean;
        if (!prev.state_code.trim() && /^[0-9]{2}/.test(clean)) {
          next.state_code = clean.slice(0, 2);
        }
      } else if (field === 'invoice_prefix') {
        next.invoice_prefix = value.toUpperCase();
      }
      return next;
    });
  };

  const handleLogoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Logo must be a PNG or JPEG image.');
      return;
    }
    if (file.size > 50 * 1024) {
      setError('Logo image must be 50 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logo: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.business_name.trim()) {
      setError('Business name is required.');
      return;
    }
    const normalizedGstin = form.gstin.trim().toUpperCase();
    if (!normalizedGstin) {
      setError('GSTIN is required.');
      return;
    }
    const gstinErr = validateGstinField(normalizedGstin);
    if (gstinErr) {
      setError(gstinErr);
      return;
    }
    const normalizedStateCode = form.state_code.trim();
    if (!STATE_CODE_REGEX.test(normalizedStateCode)) {
      setError('State code must be exactly 2 digits.');
      return;
    }
    const matchErr = validateGstinStateMatch(normalizedGstin, normalizedStateCode);
    if (matchErr) {
      setError(matchErr);
      return;
    }
    if (!form.address.trim() || !form.city.trim() || !form.state.trim()) {
      setError('Address, city, and state are required.');
      return;
    }
    if (!PINCODE_REGEX.test(form.pincode.trim())) {
      setError('Pincode must contain 4 to 10 digits.');
      return;
    }
    if (!PHONE_REGEX.test(form.phone.trim())) {
      setError('Phone number must be 7-20 valid phone characters.');
      return;
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      setError('Please enter a valid business email address.');
      return;
    }
    const normalizedPrefix = form.invoice_prefix.trim().toUpperCase();
    if (!PREFIX_REGEX.test(normalizedPrefix)) {
      setError('Invoice prefix must be 1-12 alphanumeric characters or hyphens.');
      return;
    }
    if (form.upi_id.trim() && !UPI_REGEX.test(form.upi_id.trim())) {
      setError('UPI ID must be in valid VPA format (e.g. business@bank).');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put('/business-settings', {
        ...form,
        gstin: normalizedGstin,
        state_code: normalizedStateCode,
        invoice_prefix: normalizedPrefix,
      });
      const updated = res.data?.data?.business;
      if (updated) {
        setForm({
          business_name: updated.business_name || '',
          gstin: updated.gstin || '',
          address: updated.address || '',
          city: updated.city || '',
          state: updated.state || '',
          state_code: updated.state_code || '',
          pincode: updated.pincode || '',
          phone: updated.phone || '',
          email: updated.email || '',
          invoice_prefix: updated.invoice_prefix || 'INV',
          upi_id: updated.upi_id || '',
          logo: updated.logo || '',
          bank_details: updated.bank_details || '',
          terms_and_conditions: updated.terms_and_conditions || '',
        });
      }
      setSuccess('Business settings saved successfully.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save business settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="table-empty">Loading business settings...</div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      {error && <div className="alert-error">{error}</div>}
      {success && <div className="alert-success">{success}</div>}

      <section className="card">
        <div style={{ marginBottom: 16 }}>
          <h2>Seller Profile, UPI QR &amp; Invoice Footer Settings</h2>
          <p className="muted-text">
            Configure your legal business details, GSTIN, invoice numbering prefix, UPI VPA for
            unpaid invoice QR codes, and footer bank/terms printed on PDFs.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="form-grid" noValidate>
          <div className="form-group">
            <label htmlFor="bs-name">Business Legal Name *</label>
            <input
              id="bs-name"
              type="text"
              maxLength={150}
              value={form.business_name}
              onChange={(e) => handleFieldChange('business_name', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-gstin">GSTIN *</label>
            <input
              id="bs-gstin"
              type="text"
              maxLength={15}
              value={form.gstin}
              onChange={(e) => handleFieldChange('gstin', e.target.value)}
              required
            />
            {gstinInlineError && <div className="cell-error">{gstinInlineError}</div>}
          </div>

          <div className="form-group">
            <label htmlFor="bs-prefix">Invoice Prefix *</label>
            <input
              id="bs-prefix"
              type="text"
              maxLength={12}
              placeholder="INV"
              value={form.invoice_prefix}
              onChange={(e) => handleFieldChange('invoice_prefix', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-upi">UPI ID (VPA for Payment QR)</label>
            <input
              id="bs-upi"
              type="text"
              maxLength={100}
              placeholder="business@hdfcbank"
              value={form.upi_id}
              onChange={(e) => handleFieldChange('upi_id', e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-phone">Phone *</label>
            <input
              id="bs-phone"
              type="text"
              maxLength={20}
              value={form.phone}
              onChange={(e) => handleFieldChange('phone', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-email">Email *</label>
            <input
              id="bs-email"
              type="email"
              maxLength={150}
              value={form.email}
              onChange={(e) => handleFieldChange('email', e.target.value)}
              required
            />
          </div>

          <div className="form-group form-group-full">
            <label htmlFor="bs-address">Address *</label>
            <input
              id="bs-address"
              type="text"
              maxLength={255}
              value={form.address}
              onChange={(e) => handleFieldChange('address', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-city">City *</label>
            <input
              id="bs-city"
              type="text"
              maxLength={100}
              value={form.city}
              onChange={(e) => handleFieldChange('city', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-state">State *</label>
            <input
              id="bs-state"
              type="text"
              maxLength={100}
              value={form.state}
              onChange={(e) => handleFieldChange('state', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-state-code">State Code (2 Digits) *</label>
            <input
              id="bs-state-code"
              type="text"
              maxLength={2}
              value={form.state_code}
              onChange={(e) => handleFieldChange('state_code', e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="bs-pincode">Pincode *</label>
            <input
              id="bs-pincode"
              type="text"
              maxLength={10}
              value={form.pincode}
              onChange={(e) => handleFieldChange('pincode', e.target.value)}
              required
            />
          </div>

          <div className="form-group form-group-full">
            <label htmlFor="bs-logo-file">Business Logo (Optional PNG/JPEG, max 50 KB)</label>
            <div className="toolbar-filters">
              <input
                id="bs-logo-file"
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoFileChange}
              />
              {form.logo && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => handleFieldChange('logo', '')}
                >
                  Remove Logo
                </button>
              )}
            </div>
            {form.logo && (
              <div style={{ marginTop: 8 }}>
                <img
                  src={form.logo}
                  alt="Business logo preview"
                  style={{ maxHeight: 56, borderRadius: 6, border: '1px solid var(--border)' }}
                />
              </div>
            )}
          </div>

          <div className="form-group form-group-full">
            <label htmlFor="bs-bank">Bank Details (Printed in PDF Footer)</label>
            <textarea
              id="bs-bank"
              rows={2}
              maxLength={500}
              className="filter-select"
              placeholder="Bank Name, Branch, Account No, IFSC Code"
              value={form.bank_details}
              onChange={(e) => handleFieldChange('bank_details', e.target.value)}
            />
          </div>

          <div className="form-group form-group-full">
            <label htmlFor="bs-terms">Terms &amp; Conditions (Printed in PDF Footer)</label>
            <textarea
              id="bs-terms"
              rows={3}
              maxLength={2000}
              className="filter-select"
              placeholder="1. Goods once sold...&#10;2. Subject to local jurisdiction."
              value={form.terms_and_conditions}
              onChange={(e) => handleFieldChange('terms_and_conditions', e.target.value)}
            />
          </div>

          <div className="form-group-full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn-primary btn-auto" disabled={saving}>
              {saving ? 'Saving Settings...' : 'Save Business Settings'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export default BusinessSettingsPage;
