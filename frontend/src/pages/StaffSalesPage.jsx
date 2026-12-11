import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';

const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
  CANCELLED: 'badge-muted',
};

const formatCurrency = (val) => `₹${Number(val || 0).toFixed(2)}`;
const formatDate = (val) => (val ? String(val).slice(0, 10) : '—');
const summarizeItems = (items = []) =>
  items.map((item) => `${item.product_name} × ${item.quantity}`).join(', ');

const StaffSalesPage = () => {
  const [searchParams] = useSearchParams();

  const [staffOptions, setStaffOptions] = useState([]);
  const [customerOptions, setCustomerOptions] = useState([]);

  const [staffId, setStaffId] = useState(() => searchParams.get('staff_id') || '');
  const [customerId, setCustomerId] = useState(() => searchParams.get('customer_id') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, total_pages: 1 });
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/staff'), api.get('/customers', { params: { limit: 100 } })])
      .then(([staffRes, custRes]) => {
        if (!active) return;
        setStaffOptions(staffRes.data?.data?.staff || []);
        setCustomerOptions(custRes.data?.data?.customers || []);
      })
      .catch(() => {
        // Dropdown options optional if empty
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const params = { page, limit: 10 };
    if (staffId) params.staff_id = staffId;
    if (customerId) params.customer_id = customerId;
    if (statusFilter) params.status = statusFilter;
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = toDate;

    api
      .get('/staff/sales', { params })
      .then((res) => {
        if (!active) return;
        setError('');
        const data = res.data?.data || {};
        setSales(data.sales || []);
        setPagination(data.pagination || { page: 1, limit: 10, total: 0, total_pages: 1 });
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Failed to load staff sales log.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [staffId, customerId, statusFilter, fromDate, toDate, page]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter((row) => {
      const productsText = summarizeItems(row.items).toLowerCase();
      return (
        String(row.invoice_no || '').toLowerCase().includes(q) ||
        String(row.staff_full_name || '').toLowerCase().includes(q) ||
        String(row.customer_name || '').toLowerCase().includes(q) ||
        productsText.includes(q)
      );
    });
  }, [sales, search]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      const params = { format: 'csv' };
      if (staffId) params.staff_id = staffId;
      if (customerId) params.customer_id = customerId;
      if (statusFilter) params.status = statusFilter;
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;

      const res = await api.get('/staff/sales', { params, responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'staff-sales-log.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const resetFilters = () => {
    setStaffId('');
    setCustomerId('');
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setSearch('');
    setPage(1);
  };

  return (
    <div className="page-stack">
      <div className="card toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search invoice #, staff, customer, or product..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search staff sales log"
          />

          <select
            className="filter-select"
            value={staffId}
            onChange={(e) => {
              setStaffId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by staff"
          >
            <option value="">All Staff</option>
            {staffOptions.map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.full_name} (@{s.username})
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            value={customerId}
            onChange={(e) => {
              setCustomerId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by customer"
          >
            <option value="">All Customers</option>
            {customerOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="UNPAID">Unpaid</option>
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

          {(staffId || customerId || statusFilter || fromDate || toDate || search) && (
            <button type="button" className="btn-secondary" onClick={resetFilters}>
              Clear
            </button>
          )}
        </div>

        <div className="toolbar-actions">
          <Link to="/app/staff" className="btn-secondary">
            Manage Staff
          </Link>
          <button
            type="button"
            className="btn-primary btn-auto"
            onClick={handleExportCsv}
            disabled={exporting}
          >
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="skeleton-stack" aria-label="Loading staff sales log">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="table-empty">No sales records match the selected filters.</div>
        ) : (
          <>
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Invoice No</th>
                    <th>Staff</th>
                    <th>Customer</th>
                    <th>Products</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map((row) => (
                    <tr key={row.invoice_id}>
                      <td>{formatDate(row.invoice_date)}</td>
                      <td>
                        <Link to={`/invoices/${row.invoice_id}`} className="cell-strong link-primary">
                          {row.invoice_no}
                        </Link>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="link-button"
                          title="Filter by this staff member"
                          onClick={() => {
                            setStaffId(String(row.user_id));
                            setPage(1);
                          }}
                        >
                          {row.staff_full_name}
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="link-button"
                          title="Filter by this customer"
                          onClick={() => {
                            setCustomerId(String(row.customer_id));
                            setPage(1);
                          }}
                        >
                          {row.customer_name}
                        </button>
                      </td>
                      <td>{summarizeItems(row.items)}</td>
                      <td className="cell-strong">{formatCurrency(row.grand_total)}</td>
                      <td>
                        <span className={`badge ${STATUS_BADGE_MAP[row.status] || 'badge-muted'}`}>
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar">
              <div className="muted-text">
                Showing page {pagination.page} of {pagination.total_pages} ({pagination.total}{' '}
                invoice{pagination.total === 1 ? '' : 's'})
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
          </>
        )}
      </div>
    </div>
  );
};

export default StaffSalesPage;
