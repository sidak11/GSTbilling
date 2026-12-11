import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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

const StaffDetailPage = () => {
  const { id } = useParams();

  const [profileData, setProfileData] = useState(null);
  const [sales, setSales] = useState([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [salesLoading, setSalesLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    api
      .get(`/staff/${id}`)
      .then((res) => {
        if (active) setProfileData(res.data?.data || null);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load staff profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    let active = true;
    const params = { staff_id: id, page: 1, limit: 25 };
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = toDate;

    api
      .get('/staff/sales', { params })
      .then((res) => {
        if (active) setSales(res.data?.data?.sales || []);
      })
      .catch(() => {
        if (active) setSales([]);
      })
      .finally(() => {
        if (active) setSalesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, fromDate, toDate]);

  if (loading) {
    return (
      <div className="page-stack">
        <div className="card skeleton-stack">
          <div className="skeleton skeleton-line-lg" />
          <div className="skeleton skeleton-line" />
        </div>
        <div className="grid-cards">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="card skeleton-stack">
              <div className="skeleton skeleton-line-sm" />
              <div className="skeleton skeleton-line-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !profileData?.staff) {
    return (
      <div className="page-stack">
        <Link to="/app/staff" className="btn-secondary" style={{ width: 'fit-content' }}>
          &larr; Back to Staff
        </Link>
        <div className="alert-error">{error || 'Staff member not found.'}</div>
      </div>
    );
  }

  const { staff, stats, top_customers: topCustomers, top_products: topProducts } = profileData;
  const active = Boolean(staff.is_active);

  return (
    <div className="page-stack">
      <div className="toolbar">
        <Link to="/app/staff" className="btn-secondary">
          &larr; Back to Staff
        </Link>
        <Link to={`/app/staff-sales?staff_id=${staff.user_id}`} className="btn-secondary">
          Open Full Sales Log
        </Link>
      </div>

      {/* Profile Header */}
      <section className="card">
        <div className="detail-header" style={{ borderBottom: 'none', paddingBottom: 0, marginBottom: 0 }}>
          <div>
            <h2>{staff.full_name}</h2>
            <p className="muted-text">
              <span className="mono-chip">@{staff.username}</span> &middot; Phone:{' '}
              {staff.phone || '—'} &middot; Email: {staff.email || '—'} &middot; Joined:{' '}
              {formatDate(staff.created_at)}
            </p>
          </div>
          <span className={`badge ${active ? 'badge-success' : 'badge-muted'}`}>
            {active ? 'Active' : 'Inactive'}
          </span>
        </div>
      </section>

      {/* Stat Cards */}
      <section className="grid-cards">
        <div className="card">
          <div className="card-label">Total Invoices</div>
          <div className="card-value">{stats.total_invoices}</div>
        </div>
        <div className="card">
          <div className="card-label">Total Sales</div>
          <div className="card-value">{formatCurrency(stats.total_sales)}</div>
        </div>
        <div className="card">
          <div className="card-label">Average Invoice</div>
          <div className="card-value">{formatCurrency(stats.average_invoice_value)}</div>
        </div>
        <div className="card">
          <div className="card-label">Last Sale Date</div>
          <div className="card-value">{formatDate(staff.last_sale_date)}</div>
        </div>
      </section>

      {/* Top Customers & Top Products */}
      <div className="charts-grid">
        <section className="card">
          <h3 className="section-title">Top Customers</h3>
          {topCustomers.length === 0 ? (
            <p className="muted-text">No customer sales recorded yet.</p>
          ) : (
            <div className="leaderboard-list">
              {topCustomers.map((cust, idx) => (
                <div key={cust.customer_id} className="leaderboard-item">
                  <div className="leaderboard-left">
                    <span className={`rank-badge ${idx === 0 ? 'rank-badge-top' : ''}`}>
                      #{idx + 1}
                    </span>
                    <div>
                      <div className="cell-strong">{cust.customer_name}</div>
                      <div className="cell-sub">
                        {cust.company_name} &middot; {cust.invoice_count} invoice(s)
                      </div>
                    </div>
                  </div>
                  <div className="cell-strong">{formatCurrency(cust.total_spent)}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h3 className="section-title">Top Products</h3>
          {topProducts.length === 0 ? (
            <p className="muted-text">No product sales recorded yet.</p>
          ) : (
            <div className="leaderboard-list">
              {topProducts.map((prod, idx) => (
                <div key={prod.product_id} className="leaderboard-item">
                  <div className="leaderboard-left">
                    <span className={`rank-badge ${idx === 0 ? 'rank-badge-top' : ''}`}>
                      #{idx + 1}
                    </span>
                    <div>
                      <div className="cell-strong">{prod.product_name}</div>
                      <div className="cell-sub">
                        {prod.sku} &middot; {prod.units_sold} unit(s) sold
                      </div>
                    </div>
                  </div>
                  <div className="cell-strong">{formatCurrency(prod.total_revenue)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sales History Table */}
      <section className="card table-card">
        <div className="card-header-bar">
          <h3>Sales History</h3>
          <div className="toolbar-filters">
            <label className="filter-label" htmlFor="sd-from">
              From:
              <input
                id="sd-from"
                type="date"
                className="filter-select"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </label>
            <label className="filter-label" htmlFor="sd-to">
              To:
              <input
                id="sd-to"
                type="date"
                className="filter-select"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </label>
            {(fromDate || toDate) && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {salesLoading ? (
          <div className="skeleton-stack">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" />
          </div>
        ) : sales.length === 0 ? (
          <div className="table-empty">No invoices found for this staff member.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice No</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((inv) => (
                  <tr key={inv.invoice_id}>
                    <td>
                      <Link to={`/invoices/${inv.invoice_id}`} className="cell-strong link-primary">
                        {inv.invoice_no}
                      </Link>
                    </td>
                    <td>{formatDate(inv.invoice_date)}</td>
                    <td>{inv.customer_name}</td>
                    <td>{summarizeItems(inv.items)}</td>
                    <td className="cell-strong">{formatCurrency(inv.grand_total)}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE_MAP[inv.status] || 'badge-muted'}`}>
                        {inv.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default StaffDetailPage;
