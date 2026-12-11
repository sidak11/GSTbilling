import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';

const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
};

const formatDate = (value) => (value ? String(value).slice(0, 10) : '—');
const formatCurrency = (value) => `₹${Number(value || 0).toFixed(2)}`;

const PurchasesPage = () => {
  const [purchases, setPurchases] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const fetchPurchases = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/purchases', { params });
      setPurchases(res.data?.data?.purchases || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load purchases.');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPurchases();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchPurchases]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search purchase #, vendor bill #, or supplier..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search purchases"
          />

          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by purchase status"
          >
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIAL">Partial</option>
            <option value="PAID">Paid</option>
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
          />

          {(search || statusFilter || fromDate || toDate) && (
            <button type="button" className="btn-secondary" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>

        <div className="toolbar-actions">
          <Link to="/suppliers" className="btn-secondary">
            Manage Suppliers
          </Link>
          <Link to="/purchases/new" className="btn-primary btn-auto">
            + New Purchase
          </Link>
        </div>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading purchases...</div>
        ) : purchases.length === 0 ? (
          <div className="table-empty">No matching purchases found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Purchase #</th>
                  <th>Date</th>
                  <th>Supplier</th>
                  <th>Supply</th>
                  <th>Taxable</th>
                  <th>Input GST</th>
                  <th>Total</th>
                  <th>Paid / Due</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((pur) => (
                  <tr key={pur.id}>
                    <td>
                      <Link to={`/purchases/${pur.id}`} className="cell-strong link-primary">
                        {pur.purchase_number}
                      </Link>
                      <div className="cell-sub">
                        {pur.supplier_invoice_no
                          ? `Bill: ${pur.supplier_invoice_no}`
                          : `${pur.item_count} item(s)`}
                      </div>
                    </td>
                    <td>{formatDate(pur.purchase_date)}</td>
                    <td>
                      <div className="cell-strong">{pur.supplier_name}</div>
                      <div className="cell-sub">
                        {pur.supplier_state} ({pur.supplier_state_code})
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {pur.supply_type === 'INTER_STATE' ? 'IGST' : 'CGST + SGST'}
                      </span>
                    </td>
                    <td>{formatCurrency(pur.subtotal)}</td>
                    <td>{formatCurrency(pur.total_tax)}</td>
                    <td className="cell-strong">{formatCurrency(pur.total_amount)}</td>
                    <td>
                      <div>Paid: {formatCurrency(pur.paid_amount)}</div>
                      <div className="cell-sub">Due: {formatCurrency(pur.balance_due)}</div>
                    </td>
                    <td>
                      <span className={`badge ${STATUS_BADGE_MAP[pur.status] || 'badge-muted'}`}>
                        {pur.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <Link to={`/purchases/${pur.id}`} className="btn-sm btn-secondary">
                        View
                      </Link>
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
    </div>
  );
};

export default PurchasesPage;
