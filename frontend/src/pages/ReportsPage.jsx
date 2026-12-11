import { useEffect, useState } from 'react';
import api from '../api/axios';
import { exportToCsv } from '../utils/csvExport';

const formatCurrency = (val) => `₹${Number(val || 0).toFixed(2)}`;

const GST_COLUMNS = [
  { key: 'billing_month', label: 'Month' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'total_taxable_value', label: 'Taxable Value' },
  { key: 'total_cgst', label: 'CGST' },
  { key: 'total_sgst', label: 'SGST' },
  { key: 'total_igst', label: 'IGST' },
  { key: 'total_gst_collected', label: 'Total GST' },
  { key: 'gross_revenue', label: 'Gross Revenue' },
  { key: 'total_collected', label: 'Collected' },
  { key: 'total_outstanding', label: 'Outstanding' },
];

const CUSTOMER_COLUMNS = [
  { key: 'customer_name', label: 'Customer Name' },
  { key: 'company_name', label: 'Company' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'state', label: 'State' },
  { key: 'invoice_count', label: 'Invoices' },
  { key: 'taxable_value', label: 'Taxable Value' },
  { key: 'total_gst', label: 'Total GST' },
  { key: 'total_billed', label: 'Total Billed' },
  { key: 'total_paid', label: 'Paid' },
  { key: 'outstanding_balance', label: 'Outstanding' },
];

const PRODUCT_COLUMNS = [
  { key: 'sku', label: 'SKU' },
  { key: 'product_name', label: 'Product Name' },
  { key: 'category_name', label: 'Category' },
  { key: 'hsn_code', label: 'HSN Code' },
  { key: 'gst_rate', label: 'GST %' },
  { key: 'units_sold', label: 'Units Sold' },
  { key: 'taxable_sales', label: 'Taxable Sales' },
  { key: 'total_gst', label: 'Total GST' },
  { key: 'total_revenue', label: 'Total Revenue' },
  { key: 'current_stock', label: 'Current Stock' },
];

const ReportsPage = () => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [gstRows, setGstRows] = useState([]);
  const [customerRows, setCustomerRows] = useState([]);
  const [productRows, setProductRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const params = {};
    if (fromDate) params.from_date = fromDate;
    if (toDate) params.to_date = toDate;

    Promise.all([
      api.get('/reports/gst-summary', { params }),
      api.get('/reports/customer-sales', { params }),
      api.get('/reports/product-sales', { params }),
    ])
      .then(([gstRes, custRes, prodRes]) => {
        if (!active) return;
        setError('');
        setGstRows(gstRes.data?.data?.rows || []);
        setCustomerRows(custRes.data?.data?.rows || []);
        setProductRows(prodRes.data?.data?.rows || []);
      })
      .catch((err) => {
        if (active) {
          setError(err.response?.data?.message || 'Failed to load reports.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fromDate, toDate]);

  return (
    <div className="page-stack">
      <div className="card toolbar">
        <div className="toolbar-filters">
          <label className="filter-label" htmlFor="rep-from">
            From:
            <input
              id="rep-from"
              type="date"
              className="filter-select"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </label>
          <label className="filter-label" htmlFor="rep-to">
            To:
            <input
              id="rep-to"
              type="date"
              className="filter-select"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </label>
          {(fromDate || toDate) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Clear Filter
            </button>
          )}
        </div>
        <div className="muted-text">
          Filter applies across Monthly GST, Customer Sales, and Product Sales reports.
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* Report 1: Monthly GST Summary (v_monthly_gst) */}
      <section className="card table-card">
        <div className="card-header-bar">
          <div>
            <h3>Monthly GST Summary (v_monthly_gst)</h3>
            <div className="cell-sub">Taxable value, CGST, SGST, IGST, and collection per month</div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={gstRows.length === 0}
            onClick={() => exportToCsv('monthly-gst-summary.csv', GST_COLUMNS, gstRows)}
          >
            Export to CSV
          </button>
        </div>

        {loading ? (
          <div className="table-empty">Loading monthly GST summary...</div>
        ) : gstRows.length === 0 ? (
          <div className="table-empty">No GST records match the selected date range.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Invoices</th>
                  <th>Taxable Value</th>
                  <th>CGST</th>
                  <th>SGST</th>
                  <th>IGST</th>
                  <th>Total GST</th>
                  <th>Gross Revenue</th>
                  <th>Collected</th>
                  <th>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {gstRows.map((row) => (
                  <tr key={row.billing_month}>
                    <td className="cell-strong">{row.billing_month}</td>
                    <td>{row.invoice_count}</td>
                    <td>{formatCurrency(row.total_taxable_value)}</td>
                    <td>{formatCurrency(row.total_cgst)}</td>
                    <td>{formatCurrency(row.total_sgst)}</td>
                    <td>{formatCurrency(row.total_igst)}</td>
                    <td className="cell-strong">{formatCurrency(row.total_gst_collected)}</td>
                    <td className="cell-strong">{formatCurrency(row.gross_revenue)}</td>
                    <td>{formatCurrency(row.total_collected)}</td>
                    <td>{formatCurrency(row.total_outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Report 2: Customer-wise Sales Report */}
      <section className="card table-card">
        <div className="card-header-bar">
          <div>
            <h3>Customer-wise Sales Report</h3>
            <div className="cell-sub">Billed value, GST breakdown, and outstanding balance per customer</div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={customerRows.length === 0}
            onClick={() => exportToCsv('customer-wise-sales.csv', CUSTOMER_COLUMNS, customerRows)}
          >
            Export to CSV
          </button>
        </div>

        {loading ? (
          <div className="table-empty">Loading customer sales report...</div>
        ) : customerRows.length === 0 ? (
          <div className="table-empty">No customer sales match the selected date range.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>GSTIN</th>
                  <th>State</th>
                  <th>Invoices</th>
                  <th>Taxable</th>
                  <th>GST</th>
                  <th>Total Billed</th>
                  <th>Paid</th>
                  <th>Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {customerRows.map((row) => (
                  <tr key={row.customer_id}>
                    <td>
                      <div className="cell-strong">{row.customer_name}</div>
                      <div className="cell-sub">{row.company_name}</div>
                    </td>
                    <td>
                      <span className="mono-chip">{row.gstin}</span>
                    </td>
                    <td>
                      {row.state} ({row.state_code})
                    </td>
                    <td>{row.invoice_count}</td>
                    <td>{formatCurrency(row.taxable_value)}</td>
                    <td>{formatCurrency(row.total_gst)}</td>
                    <td className="cell-strong">{formatCurrency(row.total_billed)}</td>
                    <td>{formatCurrency(row.total_paid)}</td>
                    <td>{formatCurrency(row.outstanding_balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Report 3: Product-wise Sales Report */}
      <section className="card table-card">
        <div className="card-header-bar">
          <div>
            <h3>Product-wise Sales Report</h3>
            <div className="cell-sub">Units sold, taxable revenue, GST, and gross revenue per product</div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            disabled={productRows.length === 0}
            onClick={() => exportToCsv('product-wise-sales.csv', PRODUCT_COLUMNS, productRows)}
          >
            Export to CSV
          </button>
        </div>

        {loading ? (
          <div className="table-empty">Loading product sales report...</div>
        ) : productRows.length === 0 ? (
          <div className="table-empty">No product sales match the selected date range.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>HSN</th>
                  <th>GST %</th>
                  <th>Units Sold</th>
                  <th>Taxable Sales</th>
                  <th>Total GST</th>
                  <th>Total Revenue</th>
                  <th>Current Stock</th>
                </tr>
              </thead>
              <tbody>
                {productRows.map((row) => (
                  <tr key={row.product_id}>
                    <td>
                      <div className="cell-strong">{row.product_name}</div>
                      <div className="cell-sub">{row.sku}</div>
                    </td>
                    <td>{row.category_name}</td>
                    <td>
                      <span className="mono-chip">{row.hsn_code}</span>
                    </td>
                    <td>{Number(row.gst_rate)}%</td>
                    <td className="cell-strong">{row.units_sold}</td>
                    <td>{formatCurrency(row.taxable_sales)}</td>
                    <td>{formatCurrency(row.total_gst)}</td>
                    <td className="cell-strong">{formatCurrency(row.total_revenue)}</td>
                    <td>{row.current_stock}</td>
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

export default ReportsPage;
