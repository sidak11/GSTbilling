import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';
import {
  STATE_CODE_REGEX,
  validateCustomerForm,
  validateGstinField,
  validateGstinStateMatch,
} from '../utils/validators';

const EMPTY_CUSTOMER = {
  name: '',
  company_name: '',
  gstin: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  state_code: '',
  pincode: '',
};

const CustomersPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [customers, setCustomers] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [form, setForm] = useState(EMPTY_CUSTOMER);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchCustomers = useCallback(async (query = '', targetPage = 1) => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page: targetPage, limit: 20 };
      if (query.trim()) params.search = query.trim();
      const res = await api.get('/customers', { params });
      setCustomers(res.data?.data?.customers || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCustomers(search, page);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, page, fetchCustomers]);

  const openAddModal = () => {
    setEditingCustomer(null);
    setForm(EMPTY_CUSTOMER);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (customer) => {
    setEditingCustomer(customer);
    setForm({
      name: customer.name || '',
      company_name: customer.company_name || '',
      gstin: customer.gstin || '',
      email: customer.email || '',
      phone: customer.phone || '',
      address: customer.address || '',
      city: customer.city || '',
      state: customer.state || '',
      state_code: customer.state_code || '',
      pincode: customer.pincode || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => {
      if (name === 'gstin') {
        const upper = value.toUpperCase();
        const shouldAutoFillState =
          !prev.state_code.trim() && /^[0-9]{2}/.test(upper);
        return {
          ...prev,
          gstin: upper,
          state_code: shouldAutoFillState ? upper.slice(0, 2) : prev.state_code,
        };
      }
      return {
        ...prev,
        [name]: value,
      };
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
    const clientError = validateCustomerForm(form);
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

      if (editingCustomer) {
        await api.put(`/customers/${editingCustomer.id}`, payload);
      } else {
        await api.post('/customers', payload);
      }
      setModalOpen(false);
      await fetchCustomers(search, page);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/customers/${deleteTarget.id}`);
      setDeleteTarget(null);
      await fetchCustomers(search, page);
    } catch (err) {
      setDeleteError(
        err.response?.data?.message || 'Unable to delete this customer.',
      );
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
            placeholder="Search by name, company, GSTIN, phone, or city..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search customers"
          />
        </div>
        <button type="button" className="btn-primary btn-auto" onClick={openAddModal}>
          + Add Customer
        </button>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading customers...</div>
        ) : customers.length === 0 ? (
          <div className="table-empty">No customers found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name / Company</th>
                  <th>GSTIN</th>
                  <th>Contact</th>
                  <th>Location</th>
                  <th>State Code</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <div className="cell-strong">{customer.name}</div>
                      {customer.company_name && (
                        <div className="cell-sub">{customer.company_name}</div>
                      )}
                    </td>
                    <td>
                      {customer.gstin ? (
                        <span className="mono-chip">{customer.gstin}</span>
                      ) : (
                        <span className="badge badge-muted">B2C (Unregistered)</span>
                      )}
                    </td>
                    <td>
                      <div>{customer.phone}</div>
                      {customer.email && <div className="cell-sub">{customer.email}</div>}
                    </td>
                    <td>
                      <div>
                        {customer.city}, {customer.state}
                      </div>
                      <div className="cell-sub">
                        {customer.address} - {customer.pincode}
                      </div>
                    </td>
                    <td>
                      <span className="mono-chip">{customer.state_code}</span>
                    </td>
                    <td className="text-right">
                      <div className="action-group">
                        <button
                          type="button"
                          className="btn-sm btn-secondary"
                          onClick={() => openEditModal(customer)}
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(customer);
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
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="customer-modal-title">
                {editingCustomer ? 'Edit Customer' : 'Add Customer'}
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
                    <label htmlFor="cust-name">Customer Name *</label>
                    <input
                      id="cust-name"
                      name="name"
                      value={form.name}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-company">Company Name</label>
                    <input
                      id="cust-company"
                      name="company_name"
                      value={form.company_name}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-gstin">GSTIN (15 chars, optional for B2C)</label>
                    <input
                      id="cust-gstin"
                      name="gstin"
                      maxLength={15}
                      placeholder="27AABCA1234F1Z9"
                      value={form.gstin}
                      onChange={handleFieldChange}
                    />
                    {gstinInlineError && <div className="cell-error">{gstinInlineError}</div>}
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-phone">Phone *</label>
                    <input
                      id="cust-phone"
                      name="phone"
                      value={form.phone}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-email">Email</label>
                    <input
                      id="cust-email"
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-pincode">Pincode *</label>
                    <input
                      id="cust-pincode"
                      name="pincode"
                      value={form.pincode}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group form-group-full">
                    <label htmlFor="cust-address">Address *</label>
                    <input
                      id="cust-address"
                      name="address"
                      value={form.address}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-city">City *</label>
                    <input
                      id="cust-city"
                      name="city"
                      value={form.city}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-state">State *</label>
                    <input
                      id="cust-state"
                      name="state"
                      value={form.state}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cust-state-code">State Code (2 digits) *</label>
                    <input
                      id="cust-state-code"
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
                  {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Customer"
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

export default CustomersPage;
