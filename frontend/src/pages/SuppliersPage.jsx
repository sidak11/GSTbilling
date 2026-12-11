import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';
import {
  EMAIL_REGEX,
  PHONE_REGEX,
  PINCODE_REGEX,
  STATE_CODE_REGEX,
  validateGstinField,
  validateGstinStateMatch,
} from '../utils/validators';

const EMPTY_SUPPLIER = {
  name: '',
  gstin: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  state_code: '',
  pincode: '',
};

const validateSupplierForm = (form) => {
  if (!form.name.trim()) return 'Supplier name is required.';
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

const SuppliersPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [suppliers, setSuppliers] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [form, setForm] = useState(EMPTY_SUPPLIER);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchSuppliers = useCallback(async (query = '', targetPage = 1) => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page: targetPage, limit: 20 };
      if (query.trim()) params.search = query.trim();
      const res = await api.get('/suppliers', { params });
      setSuppliers(res.data?.data?.suppliers || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSuppliers(search, page);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, page, fetchSuppliers]);

  const openAddModal = () => {
    setEditingSupplier(null);
    setForm(EMPTY_SUPPLIER);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (supplier) => {
    setEditingSupplier(supplier);
    setForm({
      name: supplier.name || '',
      gstin: supplier.gstin || '',
      phone: supplier.phone || '',
      email: supplier.email || '',
      address: supplier.address || '',
      city: supplier.city || '',
      state: supplier.state || '',
      state_code: supplier.state_code || '',
      pincode: supplier.pincode || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      if (name === 'gstin') {
        const upper = value.toUpperCase();
        const shouldAutoFillState = !prev.state_code.trim() && /^[0-9]{2}/.test(upper);
        return {
          ...prev,
          gstin: upper,
          state_code: shouldAutoFillState ? upper.slice(0, 2) : prev.state_code,
        };
      }
      return { ...prev, [name]: value };
    });
  };

  const trimmedGstin = form.gstin.trim().toUpperCase();
  const trimmedStateCode = form.state_code.trim();
  const gstinInlineError = trimmedGstin.length === 15 ? validateGstinField(trimmedGstin) : '';
  const stateMatchInlineError =
    trimmedGstin.length >= 2 && STATE_CODE_REGEX.test(trimmedStateCode)
      ? validateGstinStateMatch(trimmedGstin, trimmedStateCode)
      : '';

  const handleSave = async (e) => {
    e.preventDefault();
    const clientError = validateSupplierForm(form);
    if (clientError) {
      setFormError(clientError);
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const normalizedGstin = form.gstin.trim() ? form.gstin.trim().toUpperCase() : null;
      const resolvedStateCode =
        !form.state_code.trim() && normalizedGstin
          ? normalizedGstin.slice(0, 2)
          : form.state_code.trim();

      const payload = {
        ...form,
        gstin: normalizedGstin,
        state_code: resolvedStateCode,
      };

      if (editingSupplier) {
        await api.put(`/suppliers/${editingSupplier.id}`, payload);
      } else {
        await api.post('/suppliers', payload);
      }
      setModalOpen(false);
      await fetchSuppliers(search, page);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/suppliers/${deleteTarget.id}`);
      setDeleteTarget(null);
      await fetchSuppliers(search, page);
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'Unable to delete this supplier.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search by supplier name, GSTIN, phone, or city..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search suppliers"
          />
        </div>
        <button type="button" className="btn-primary btn-auto" onClick={openAddModal}>
          + Add Supplier
        </button>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading suppliers...</div>
        ) : suppliers.length === 0 ? (
          <div className="table-empty">No suppliers found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>GSTIN</th>
                  <th>Contact</th>
                  <th>Location</th>
                  <th>State Code</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((sup) => (
                  <tr key={sup.id}>
                    <td>
                      <div className="cell-strong">{sup.name}</div>
                      <div className="cell-sub">{sup.purchase_count || 0} purchase(s)</div>
                    </td>
                    <td>
                      {sup.gstin ? (
                        <span className="mono-chip">{sup.gstin}</span>
                      ) : (
                        <span className="badge badge-muted">Unregistered</span>
                      )}
                    </td>
                    <td>
                      <div>{sup.phone}</div>
                      {sup.email && <div className="cell-sub">{sup.email}</div>}
                    </td>
                    <td>
                      <div>
                        {sup.city}, {sup.state}
                      </div>
                      <div className="cell-sub">
                        {sup.address} - {sup.pincode}
                      </div>
                    </td>
                    <td>
                      <span className="mono-chip">{sup.state_code}</span>
                    </td>
                    <td className="text-right">
                      <div className="action-group">
                        <button
                          type="button"
                          className="btn-sm btn-secondary"
                          onClick={() => openEditModal(sup)}
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(sup);
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && pagination.total > 0 && (
          <div className="pagination-bar">
            <div className="muted-text">
              Showing page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
            </div>
            <div className="action-group">
              <button
                type="button"
                className="btn-sm btn-secondary"
                disabled={pagination.page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn-sm btn-secondary"
                disabled={pagination.page >= pagination.total_pages}
                onClick={() => setPage((prev) => prev + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-modal-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="supplier-modal-title">
                {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSave} noValidate>
              <div className="modal-body">
                {formError && <div className="alert-error">{formError}</div>}

                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="sup-name">Supplier Name *</label>
                    <input
                      id="sup-name"
                      name="name"
                      value={form.name}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-gstin">GSTIN (15 chars, optional)</label>
                    <input
                      id="sup-gstin"
                      name="gstin"
                      maxLength={15}
                      placeholder="27AAACT1122M1ZH"
                      value={form.gstin}
                      onChange={handleFieldChange}
                    />
                    {gstinInlineError && <div className="cell-error">{gstinInlineError}</div>}
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-phone">Phone *</label>
                    <input
                      id="sup-phone"
                      name="phone"
                      value={form.phone}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-email">Email</label>
                    <input
                      id="sup-email"
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-pincode">Pincode *</label>
                    <input
                      id="sup-pincode"
                      name="pincode"
                      value={form.pincode}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-state-code">State Code (2 digits) *</label>
                    <input
                      id="sup-state-code"
                      name="state_code"
                      maxLength={2}
                      placeholder="27"
                      value={form.state_code}
                      onChange={handleFieldChange}
                      required
                    />
                    {stateMatchInlineError && (
                      <div className="cell-error">{stateMatchInlineError}</div>
                    )}
                  </div>
                  <div className="form-group form-group-full">
                    <label htmlFor="sup-address">Address *</label>
                    <input
                      id="sup-address"
                      name="address"
                      value={form.address}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-city">City *</label>
                    <input
                      id="sup-city"
                      name="city"
                      value={form.city}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sup-state">State *</label>
                    <input
                      id="sup-state"
                      name="state"
                      value={form.state}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={saving}>
                  {saving ? 'Saving...' : editingSupplier ? 'Update Supplier' : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Supplier"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This cannot be undone.`
            : ''
        }
        error={deleteError}
        deleting={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteError('');
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

export default SuppliersPage;
