import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import Toast from '../components/Toast';

const EMPTY_CREATE = {
  full_name: '',
  username: '',
  phone: '',
  email: '',
  password: '',
};

const formatCurrency = (val) => `₹${Number(val || 0).toFixed(2)}`;
const formatDate = (val) => (val ? String(val).slice(0, 10) : '—');

const StaffPage = () => {
  const [staff, setStaff] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [toast, setToast] = useState(null);

  // Add / Edit modal state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [form, setForm] = useState(EMPTY_CREATE);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset password modal state
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [resetting, setResetting] = useState(false);

  // Activate / Deactivate confirmation dialog state
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchStaff = useCallback(async (q = search, st = statusFilter) => {
    setPageError('');
    try {
      const params = {};
      if (q.trim()) params.search = q.trim();
      if (st) params.status = st;
      const res = await api.get('/staff', { params });
      setStaff(res.data?.data?.staff || []);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load staff list.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;

      api
        .get('/staff', { params })
        .then((res) => {
          if (active) {
            setPageError('');
            setStaff(res.data?.data?.staff || []);
          }
        })
        .catch((err) => {
          if (active) {
            setPageError(err.response?.data?.message || 'Failed to load staff list.');
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, statusFilter]);

  const openAddModal = () => {
    setEditingStaff(null);
    setForm(EMPTY_CREATE);
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (member) => {
    setEditingStaff(member);
    setForm({
      full_name: member.full_name || '',
      username: member.username || '',
      phone: member.phone || '',
      email: member.email || '',
      password: '',
    });
    setFormError('');
    setFormModalOpen(true);
  };

  const validateStaffForm = () => {
    if (!form.full_name.trim()) return 'Full name is required.';
    if (!editingStaff) {
      if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(form.username.trim())) {
        return 'Username must be 3-80 characters (letters, numbers, ., _, -).';
      }
      if (form.password.length < 8) {
        return 'Temporary password must be at least 8 characters.';
      }
    }
    if (!/^[0-9]{10}$/.test(form.phone.trim())) {
      return 'Phone number must be exactly 10 digits.';
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Please enter a valid email address.';
    }
    return '';
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    const clientErr = validateStaffForm();
    if (clientErr) {
      setFormError(clientErr);
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      if (editingStaff) {
        await api.put(`/staff/${editingStaff.user_id}`, {
          full_name: form.full_name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim() || null,
        });
        setToast({ type: 'success', message: `Updated ${form.full_name.trim()}.` });
      } else {
        await api.post('/staff', {
          full_name: form.full_name.trim(),
          username: form.username.trim(),
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          password: form.password,
        });
        setToast({ type: 'success', message: `Created staff account @${form.username.trim()}.` });
      }
      setFormModalOpen(false);
      await fetchStaff();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!passwordTarget) return;
    setPasswordError('');

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setResetting(true);
    try {
      await api.patch(`/staff/${passwordTarget.user_id}/password`, { password: newPassword });
      setToast({
        type: 'success',
        message: `Password reset for @${passwordTarget.username}.`,
      });
      setPasswordTarget(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setUpdatingStatus(true);
    setStatusError('');
    const nextActive = !statusTarget.is_active;
    try {
      await api.patch(`/staff/${statusTarget.user_id}/status`, { is_active: nextActive });
      setToast({
        type: 'success',
        message: `${statusTarget.full_name} is now ${nextActive ? 'Active' : 'Inactive'}.`,
      });
      setStatusTarget(null);
      await fetchStaff();
    } catch (err) {
      setStatusError(err.response?.data?.message || 'Failed to update staff status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="page-stack">
      <Toast toast={toast} onClose={() => setToast(null)} />

      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search by name, username, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search staff"
          />
          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by staff status"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className="toolbar-actions">
          <Link to="/app/staff-sales" className="btn-secondary">
            Staff Sales Log
          </Link>
          <button type="button" className="btn-primary btn-auto" onClick={openAddModal}>
            + Add Staff
          </button>
        </div>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="skeleton-stack" aria-label="Loading staff">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
          </div>
        ) : staff.length === 0 ? (
          <div className="table-empty">
            No staff members match your filters. Click <strong>+ Add Staff</strong> to create one.
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Username</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th>Invoices</th>
                  <th>Total Sales</th>
                  <th>Last Sale</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => {
                  const active = Boolean(member.is_active);
                  return (
                    <tr key={member.user_id}>
                      <td>
                        <Link
                          to={`/app/staff/${member.user_id}`}
                          className="cell-strong link-primary"
                        >
                          {member.full_name}
                        </Link>
                        {member.email && <div className="cell-sub">{member.email}</div>}
                      </td>
                      <td>
                        <span className="mono-chip">@{member.username}</span>
                      </td>
                      <td>{member.phone || <span className="cell-sub">—</span>}</td>
                      <td>
                        <span className={`badge ${active ? 'badge-success' : 'badge-muted'}`}>
                          {active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>{formatDate(member.created_at)}</td>
                      <td>{member.total_invoices}</td>
                      <td className="cell-strong">{formatCurrency(member.total_sales)}</td>
                      <td>{formatDate(member.last_sale_date)}</td>
                      <td className="text-right">
                        <div className="action-group">
                          <Link
                            to={`/app/staff/${member.user_id}`}
                            className="btn-sm btn-secondary"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            onClick={() => openEditModal(member)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            onClick={() => {
                              setPasswordError('');
                              setNewPassword('');
                              setConfirmPassword('');
                              setPasswordTarget(member);
                            }}
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            className={`btn-sm ${active ? 'btn-danger-outline' : 'btn-secondary'}`}
                            onClick={() => {
                              setStatusError('');
                              setStatusTarget(member);
                            }}
                          >
                            {active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      {formModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-modal-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="staff-modal-title">
                {editingStaff ? `Edit Staff · @${editingStaff.username}` : 'Add Staff Account'}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setFormModalOpen(false)}
                disabled={saving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveStaff} noValidate>
              <div className="modal-body">
                {formError && <div className="alert-error">{formError}</div>}
                <div className="login-form">
                  <div className="form-group">
                    <label htmlFor="staff-name">Full Name *</label>
                    <input
                      id="staff-name"
                      value={form.full_name}
                      onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                      required
                    />
                  </div>

                  {!editingStaff && (
                    <div className="form-group">
                      <label htmlFor="staff-username">Username *</label>
                      <input
                        id="staff-username"
                        placeholder="e.g. rohit_cashier"
                        value={form.username}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, username: e.target.value }))
                        }
                        required
                      />
                    </div>
                  )}

                  <div className="form-group">
                    <label htmlFor="staff-phone">Phone (10 digits) *</label>
                    <input
                      id="staff-phone"
                      maxLength={10}
                      placeholder="9876543210"
                      value={form.phone}
                      onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="staff-email">Email</label>
                    <input
                      id="staff-email"
                      type="email"
                      placeholder="staff@gstbilling.in"
                      value={form.email}
                      onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    />
                  </div>

                  {!editingStaff && (
                    <div className="form-group">
                      <label htmlFor="staff-password">Temporary Password (min 8 chars) *</label>
                      <input
                        id="staff-password"
                        type="password"
                        value={form.password}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, password: e.target.value }))
                        }
                        required
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setFormModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={saving}>
                  {saving ? 'Saving...' : editingStaff ? 'Save Changes' : 'Create Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {passwordTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-pw-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="reset-pw-title">Reset Password · @{passwordTarget.username}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPasswordTarget(null)}
                disabled={resetting}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleResetPassword} noValidate>
              <div className="modal-body">
                {passwordError && <div className="alert-error">{passwordError}</div>}
                <div className="login-form">
                  <div className="form-group">
                    <label htmlFor="reset-new-pw">New Password (min 8 chars) *</label>
                    <input
                      id="reset-new-pw"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="reset-confirm-pw">Confirm Password *</label>
                    <input
                      id="reset-confirm-pw"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPasswordTarget(null)}
                  disabled={resetting}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={resetting}>
                  {resetting ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(statusTarget)}
        title={
          statusTarget
            ? `${statusTarget.is_active ? 'Deactivate' : 'Activate'} ${statusTarget.full_name}`
            : 'Confirm Status Change'
        }
        message={
          statusTarget
            ? statusTarget.is_active
              ? `Deactivating @${statusTarget.username} will block them from signing in while preserving all historical invoices.`
              : `Activating @${statusTarget.username} will allow them to sign in again.`
            : ''
        }
        error={statusError}
        deleting={updatingStatus}
        confirmLabel={statusTarget?.is_active ? 'Deactivate' : 'Activate'}
        pendingLabel="Updating..."
        onConfirm={handleConfirmStatusChange}
        onCancel={() => {
          setStatusError('');
          setStatusTarget(null);
        }}
      />
    </div>
  );
};

export default StaffPage;
