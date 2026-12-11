import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../api/axios';
import { useAuth } from '../context/authContextValue';

const formatCurrency = (val) => `₹${Number(val || 0).toLocaleString('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const shortLabel = (name, max = 18) => {
  if (!name) return '';
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
};

const PERIOD_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
];

const summarizeItems = (items = []) =>
  items.map((item) => `${item.product_name} × ${item.quantity}`).join(', ');

const formatDate = (val) => (val ? String(val).slice(0, 10) : '—');

const DashboardPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [analytics, setAnalytics] = useState({
    kpis: {
      today_sales: 0,
      today_invoices: 0,
      month_sales: 0,
      month_invoices: 0,
      total_outstanding: 0,
      open_invoices: 0,
      low_stock_count: 0,
    },
    monthly_sales: [],
    top_products: [],
  });
  const [activeStaffCount, setActiveStaffCount] = useState(0);
  const [perfPeriod, setPerfPeriod] = useState('month');
  const [staffPerf, setStaffPerf] = useState([]);
  const [recentStaffSales, setRecentStaffSales] = useState([]);
  const [perfLoading, setPerfLoading] = useState(() => isAdmin);
  const [loading, setLoading] = useState(() => isAdmin);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdmin) return undefined;

    let active = true;

    Promise.all([
      api.get('/reports/dashboard'),
      api.get('/staff', { params: { status: 'active' } }),
      api.get('/staff/sales', { params: { page: 1, limit: 10 } }),
    ])
      .then(([dashRes, staffRes, salesRes]) => {
        if (!active) return;
        if (dashRes.data?.data) {
          setAnalytics(dashRes.data.data);
        }
        setActiveStaffCount((staffRes.data?.data?.staff || []).length);
        setRecentStaffSales(salesRes.data?.data?.sales || []);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Failed to load dashboard analytics.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;

    let active = true;
    api
      .get('/staff/performance', { params: { period: perfPeriod } })
      .then((res) => {
        if (active) {
          setStaffPerf(res.data?.data?.performance || []);
        }
      })
      .catch(() => {
        if (active) setStaffPerf([]);
      })
      .finally(() => {
        if (active) setPerfLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isAdmin, perfPeriod]);

  const { kpis, monthly_sales: monthlySales, top_products: topProducts } = analytics;
  const barChartData = topProducts.map((p) => ({
    ...p,
    short_name: shortLabel(p.product_name, 16),
  }));

  return (
    <div className="dashboard-stack">
      <section className="dashboard-hero toolbar">
        <div>
          <h2>Welcome, {user?.full_name || user?.username}</h2>
        </div>
        <div className="toolbar-actions">
          <Link to="/invoices/new" className="btn-hero-action">
            + New Invoice
          </Link>
        </div>
      </section>

      {error && <div className="alert-error">{error}</div>}

      {isAdmin ? (
        <>
          <section className="grid-cards">
            <div className="card kpi-card-primary">
              <div className="card-label">Today&apos;s Sales</div>
              <div className="card-value">{formatCurrency(kpis.today_sales)}</div>
              <div className="cell-sub">{kpis.today_invoices} invoice(s) today</div>
            </div>

            <div className="card kpi-card-success">
              <div className="card-label">This Month&apos;s Sales</div>
              <div className="card-value">{formatCurrency(kpis.month_sales)}</div>
              <div className="cell-sub">{kpis.month_invoices} invoice(s) this month</div>
            </div>

            <Link to="/payments" className="card kpi-card-primary card-interactive">
              <div className="card-label">Total Outstanding</div>
              <div className="card-value">{formatCurrency(kpis.total_outstanding)}</div>
              <div className="cell-sub">{kpis.open_invoices} open invoice(s) &rarr;</div>
            </Link>

            <Link to="/inventory" className="card kpi-card-success card-interactive">
              <div className="card-label">Low Stock Alerts</div>
              <div className="card-value">{kpis.low_stock_count}</div>
              <div className="cell-sub">Products at or below reorder level &rarr;</div>
            </Link>

            <Link to="/app/staff" className="card kpi-card-primary card-interactive">
              <div className="card-label">Active Staff</div>
              <div className="card-value">{activeStaffCount}</div>
              <div className="cell-sub">Manage cashier accounts &rarr;</div>
            </Link>
          </section>

          <section className="charts-grid">
            <div className="card">
              <h3 className="section-title">Monthly Sales Trend</h3>
              {loading ? (
                <div className="table-empty">Loading chart...</div>
              ) : monthlySales.length === 0 ? (
                <div className="table-empty">No monthly sales data yet.</div>
              ) : (
                <div className="chart-container">
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={monthlySales} margin={{ top: 10, right: 16, left: 8, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="billing_month" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => formatCurrency(value)} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="gross_revenue"
                        name="Gross Sales"
                        stroke="var(--primary)"
                        strokeWidth={3}
                        dot={{ r: 4, fill: 'var(--primary)' }}
                      />
                      <Line
                        type="monotone"
                        dataKey="total_taxable_value"
                        name="Taxable Value"
                        stroke="var(--success)"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: 'var(--success)' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <h3 className="section-title">Top 5 Products by Revenue</h3>
              {loading ? (
                <div className="table-empty">Loading chart...</div>
              ) : barChartData.length === 0 ? (
                <div className="table-empty">No product sales data yet.</div>
              ) : (
                <div className="chart-container">
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={barChartData} margin={{ top: 10, right: 16, left: 8, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="short_name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip
                        formatter={(value) => formatCurrency(value)}
                        labelFormatter={(_, payload) => payload?.[0]?.payload?.product_name || ''}
                      />
                      <Bar
                        dataKey="total_revenue"
                        name="Revenue"
                        fill="var(--primary)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Staff Performance Chart & Leaderboard */}
          <section className="card">
            <div className="toolbar" style={{ marginBottom: 16 }}>
              <div>
                <h3 className="section-title" style={{ marginBottom: 2 }}>
                  Staff Performance
                </h3>
                <div className="cell-sub">Non-cancelled sales per cashier</div>
              </div>
              <div className="period-toggle" role="group" aria-label="Performance period">
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`period-btn ${perfPeriod === opt.key ? 'period-btn-active' : ''}`}
                    onClick={() => {
                      setPerfLoading(true);
                      setPerfPeriod(opt.key);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {perfLoading ? (
              <div className="skeleton-stack" style={{ padding: 0 }}>
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" />
              </div>
            ) : staffPerf.length === 0 ? (
              <div className="table-empty">No staff performance data available.</div>
            ) : (
              <div className="staff-perf-grid">
                <div className="chart-container">
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={staffPerf}
                      margin={{ top: 10, right: 16, left: 8, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="full_name" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value) => formatCurrency(value)} />
                      <Bar
                        dataKey="total_sales"
                        name="Sales"
                        fill="var(--success)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="leaderboard-list">
                  {staffPerf.map((member, idx) => (
                    <div key={member.user_id} className="leaderboard-item">
                      <div className="leaderboard-left">
                        <span className={`rank-badge ${idx === 0 ? 'rank-badge-top' : ''}`}>
                          #{idx + 1}
                        </span>
                        <div>
                          <Link
                            to={`/app/staff/${member.user_id}`}
                            className="cell-strong link-primary"
                          >
                            {member.full_name}
                          </Link>
                          <div className="cell-sub">
                            @{member.username} &middot; {member.total_invoices} invoice(s)
                          </div>
                        </div>
                      </div>
                      <div className="cell-strong">{formatCurrency(member.total_sales)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Recent Sales by Staff (Last 10) */}
          <section className="card table-card">
            <div className="card-header-bar">
              <h3>Recent Sales by Staff</h3>
              <Link to="/app/staff-sales" className="btn-sm btn-secondary">
                View All &rarr;
              </Link>
            </div>
            {loading ? (
              <div className="skeleton-stack">
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-line" />
              </div>
            ) : recentStaffSales.length === 0 ? (
              <div className="table-empty">No recent sales recorded yet.</div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Staff</th>
                      <th>Customer</th>
                      <th>Items</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentStaffSales.map((row) => (
                      <tr key={row.invoice_id}>
                        <td>
                          <div>{formatDate(row.invoice_date)}</div>
                          <div className="cell-sub">
                            <Link to={`/invoices/${row.invoice_id}`} className="link-primary">
                              {row.invoice_no}
                            </Link>
                          </div>
                        </td>
                        <td>
                          <Link to={`/app/staff/${row.user_id}`} className="cell-strong link-primary">
                            {row.staff_full_name}
                          </Link>
                        </td>
                        <td>{row.customer_name}</td>
                        <td>{summarizeItems(row.items)}</td>
                        <td className="text-right cell-strong">
                          {formatCurrency(row.grand_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="card">
          <h3>Staff Workspace</h3>
          <p className="muted-text">
            Use Quick Navigation below to manage customers, products, stock purchases, invoices,
            and customer payments. Financial reports and record deletion are restricted to
            administrators.
          </p>
        </section>
      )}

      <section className="card">
        <h3>Quick Navigation</h3>
        <div className="quick-links">
          <Link to="/customers" className="quick-link-chip">Customers</Link>
          <Link to="/products" className="quick-link-chip">Products</Link>
          <Link to="/inventory" className="quick-link-chip">Inventory</Link>
          <Link to="/invoices" className="quick-link-chip">Invoices</Link>
          <Link to="/payments" className="quick-link-chip">Payments</Link>
          {isAdmin && (
            <>
              <Link to="/app/staff" className="quick-link-chip">Staff</Link>
              <Link to="/app/staff-sales" className="quick-link-chip">Staff Sales</Link>
              <Link to="/reports" className="quick-link-chip">Reports</Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
};

export default DashboardPage;
