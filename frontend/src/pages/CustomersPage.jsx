import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';
import { validateCustomerForm } from '../utils/validators';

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

  const fetchCustomers = useCallback(async (query = '') => {
    setLoading(true);
    setPageError('');
    try {
      const res = await api.get('/customers', {
        params: query.trim() ? { search: query.trim() } : {},
      });
      setCustomers(res.data?.data?.customers || []);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCustomers(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, fetchCustomers]);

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
    setForm((prev) => ({
      ...prev,
      [name]: name === 'gstin' ? value.toUpperCase() : value,
    }));
  };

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
      const payload = {
        ...form,
        gstin: form.gstin.trim() ? form.gstin.trim().toUpperCase() : null,
      };

      if (editingCustomer) {
        await api.put(`/customers/${editingCustomer.id}`, payload);
      } else {
        await api.post('/customers', payload);
      }
      setModalOpen(false);
      await fetchCustomers(search);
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
      await fetchCustomers(search);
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
            onChange={(e) => setSearch(e.target.value)}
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
                      placeholder="27AABCA1234F1Z5"
                      value={form.gstin}
                      onChange={handleFieldChange}
                    />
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
