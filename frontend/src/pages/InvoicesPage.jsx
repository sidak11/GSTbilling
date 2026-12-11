import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';

const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
  CANCELLED: 'badge-muted',
};

const formatDate = (value) => {
  if (!value) return '—';
  return String(value).slice(0, 10);
};

const formatCurrency = (value) => `₹${Number(value || 0).toFixed(2)}`;

const InvoicesPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [invoices, setInvoices] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/invoices', { params });
      setInvoices(res.data?.data?.invoices || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchInvoices();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchInvoices]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelError('');
    setCancelling(true);
    try {
      await api.patch(`/invoices/${cancelTarget.id}/cancel`);
      setCancelTarget(null);
      await fetchInvoices();
    } catch (err) {
      setCancelError(err.response?.data?.message || 'Failed to cancel invoice.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search invoice # or customer..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search invoices"
          />

          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by invoice status"
          >
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <input
            type="date"
            className="filter-select"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            title="From date"
          />

          <input
            type="date"
            className="filter-select"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            title="To date"
          />

          {(search || statusFilter || fromDate || toDate) && (
            <button type="button" className="btn-secondary" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>

        <Link to="/invoices/new" className="btn-primary btn-auto">
          + New Invoice
        </Link>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading invoices...</div>
        ) : invoices.length === 0 ? (
          <div className="table-empty">No matching invoices found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Supply</th>
                  <th>Subtotal</th>
                  <th>GST</th>
                  <th>Total</th>
                  <th>Paid / Balance</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <Link to={`/invoices/${inv.id}`} className="cell-strong link-primary">
                        {inv.invoice_number}
                      </Link>
                      <div className="cell-sub">{inv.item_count} item(s)</div>
                    </td>
                    <td>{formatDate(inv.invoice_date)}</td>
                    <td>
                      <div className="cell-strong">{inv.customer_name}</div>
                      <div className="cell-sub">
                        {inv.customer_company || 'B2C'} &middot; {inv.customer_state} (
                        {inv.customer_state_code})
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {inv.supply_type === 'INTER_STATE' ? 'IGST' : 'CGST + SGST'}
                      </span>
                    </td>
                    <td>{formatCurrency(inv.subtotal)}</td>
                    <td>{formatCurrency(inv.total_tax)}</td>
                    <td className="cell-strong">{formatCurrency(inv.total_amount)}</td>
                    <td>
                      <div>Paid: {formatCurrency(inv.paid_amount)}</div>
                      <div className="cell-sub">Due: {formatCurrency(inv.balance_due)}</div>
                    </td>
                    <td>
                      <span className={`badge ${STATUS_BADGE_MAP[inv.status] || 'badge-muted'}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="action-group">
                        <Link to={`/invoices/${inv.id}`} className="btn-sm btn-secondary">
                          View
                        </Link>
                        {isAdmin &&
                          inv.status !== 'CANCELLED' &&
                          Number(inv.paid_amount || 0) === 0 &&
                          Number(inv.credit_notes_total || 0) === 0 && (
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => {
                              setCancelError('');
                              setCancelTarget(inv);
                            }}
                          >
                            Cancel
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

      <ConfirmDeleteModal
        open={Boolean(cancelTarget)}
        title={cancelTarget ? `Cancel ${cancelTarget.invoice_number}` : 'Cancel Invoice'}
        message={
          cancelTarget
            ? `Are you sure you want to cancel "${cancelTarget.invoice_number}" for ${cancelTarget.customer_name}? Stock will be restored automatically.`
            : ''
        }
        error={cancelError}
        deleting={cancelling}
        confirmLabel="Confirm Cancel"
        pendingLabel="Cancelling..."
        cancelLabel="Keep Invoice"
        onConfirm={handleConfirmCancel}
        onCancel={() => {
          setCancelError('');
          setCancelTarget(null);
        }}
      />
    </div>
  );
};

export default InvoicesPage;
