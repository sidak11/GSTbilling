import { useEffect, useMemo, useState } from 'react';
import api from '../api/axios';

const formatCurrency = (val) => {
  const num = Number(val || 0);
  const abs = Math.abs(num).toFixed(2);
  return num < 0 ? `-₹${abs}` : `₹${abs}`;
};

const sumRows = (rows, keys) => {
  const totals = {};
  for (const key of keys) totals[key] = 0;
  for (const row of rows) {
    for (const key of keys) {
      totals[key] += Number(row[key] || 0);
    }
  }
  return totals;
};

const REPORT_TABS = [
  { id: 'gstr3b', label: 'GSTR-3B Summary', endpoint: '/reports/gstr3b-summary' },
  { id: 'gstr1-b2b', label: 'GSTR-1 B2B', endpoint: '/reports/gstr1-b2b' },
  { id: 'gstr1-b2c', label: 'GSTR-1 B2C', endpoint: '/reports/gstr1-b2c' },
  { id: 'hsn', label: 'HSN Summary', endpoint: '/reports/hsn-summary' },
  { id: 'credit-notes', label: 'Credit Notes', endpoint: '/reports/credit-notes' },
  { id: 'ageing', label: 'Receivables Ageing', endpoint: '/reports/receivables-ageing' },
  { id: 'overview', label: 'Sales & Monthly Overview', endpoint: null },
];

const ReportsPage = () => {
  const [activeTab, setActiveTab] = useState('gstr3b');
  const [month, setMonth] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [gstr3bData, setGstr3bData] = useState({ rows: [], summary: null });
  const [b2bRows, setB2bRows] = useState([]);
  const [b2cRows, setB2cRows] = useState([]);
  const [hsnRows, setHsnRows] = useState([]);
  const [creditNoteRows, setCreditNoteRows] = useState([]);
  const [ageingData, setAgeingData] = useState({ rows: [], summary: null, asOfDate: '' });

  const [gstRows, setGstRows] = useState([]);
  const [customerRows, setCustomerRows] = useState([]);
  const [productRows, setProductRows] = useState([]);

  const [loadedKey, setLoadedKey] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [error, setError] = useState('');

  const filterParams = useMemo(() => {
    const p = {};
    if (month) {
      p.month = month;
    } else {
      if (fromDate) p.from_date = fromDate;
      if (toDate) p.to_date = toDate;
    }
    return p;
  }, [month, fromDate, toDate]);

  const filterKey = useMemo(() => JSON.stringify(filterParams), [filterParams]);

  // Load highlighted GSTR-3B Net Payable card whenever date/month filters change
  const cardQueryKey = `gstr3b|${filterKey}`;
  useEffect(() => {
    let active = true;
    api
      .get('/reports/gstr3b-summary', { params: filterParams })
      .then((res) => {
        if (!active) return;
        setGstr3bData({
          rows: res.data?.data?.rows || [],
          summary: res.data?.data?.summary || null,
        });
        if (activeTab === 'gstr3b') {
          setError('');
          setLoadedKey(cardQueryKey);
        }
      })
      .catch((err) => {
        if (active && activeTab === 'gstr3b') {
          setError(err.response?.data?.message || 'Failed to load GSTR-3B summary.');
          setLoadedKey(cardQueryKey);
        }
      });

    return () => {
      active = false;
    };
  }, [filterParams, cardQueryKey, activeTab]);

  // Load active tab dataset (except gstr3b which is already loaded above)
  const tabQueryKey = `${activeTab}|${filterKey}`;
  useEffect(() => {
    if (activeTab === 'gstr3b') return undefined;
    let active = true;

    const loadTab = async () => {
      if (activeTab === 'overview') {
        const [gstRes, custRes, prodRes] = await Promise.all([
          api.get('/reports/gst-summary', { params: filterParams }),
          api.get('/reports/customer-sales', { params: filterParams }),
          api.get('/reports/product-sales', { params: filterParams }),
        ]);
        if (!active) return;
        setGstRows(gstRes.data?.data?.rows || []);
        setCustomerRows(custRes.data?.data?.rows || []);
        setProductRows(prodRes.data?.data?.rows || []);
        return;
      }

      const tabDef = REPORT_TABS.find((t) => t.id === activeTab);
      if (!tabDef?.endpoint) return;
      const res = await api.get(tabDef.endpoint, { params: filterParams });
      if (!active) return;

      const payload = res.data?.data || {};
      if (activeTab === 'gstr1-b2b') setB2bRows(payload.rows || []);
      else if (activeTab === 'gstr1-b2c') setB2cRows(payload.rows || []);
      else if (activeTab === 'hsn') setHsnRows(payload.rows || []);
      else if (activeTab === 'credit-notes') setCreditNoteRows(payload.rows || []);
      else if (activeTab === 'ageing') {
        setAgeingData({
          rows: payload.rows || [],
          summary: payload.summary || null,
          asOfDate: payload.as_of_date || '',
        });
      }
    };

    loadTab()
      .then(() => {
        if (!active) return;
        setError('');
        setLoadedKey(tabQueryKey);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load report.');
        setLoadedKey(tabQueryKey);
      });

    return () => {
      active = false;
    };
  }, [activeTab, filterParams, tabQueryKey]);

  const loading = loadedKey !== tabQueryKey;

  const handleDownloadCsv = async (endpoint, fallbackFilename, buttonKey) => {
    try {
      setDownloadingId(buttonKey);
      const res = await api.get(endpoint, {
        params: { ...filterParams, format: 'csv' },
        responseType: 'blob',
      });
      const disposition = res.headers?.['content-disposition'] || '';
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || fallbackFilename;

      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to export CSV.');
    } finally {
      setDownloadingId('');
    }
  };

  const gstr3bSummary = gstr3bData.summary || {};

  const gstr3bTotals = useMemo(
    () =>
      sumRows(gstr3bData.rows, [
        'invoice_count',
        'credit_note_count',
        'purchase_count',
        'net_outward_taxable',
        'output_cgst',
        'output_sgst',
        'output_igst',
        'total_output_tax',
        'total_itc',
        'net_cgst_payable',
        'net_sgst_payable',
        'net_igst_payable',
        'total_net_tax_payable',
      ]),
    [gstr3bData.rows],
  );

  const b2bTotals = useMemo(
    () =>
      sumRows(b2bRows, [
        'taxable_value',
        'cgst_amount',
        'sgst_amount',
        'igst_amount',
        'total_tax',
        'rate_invoice_value',
      ]),
    [b2bRows],
  );

  const b2cTotals = useMemo(
    () =>
      sumRows(b2cRows, [
        'invoice_count',
        'taxable_value',
        'cgst_amount',
        'sgst_amount',
        'igst_amount',
        'total_tax',
        'total_value',
      ]),
    [b2cRows],
  );

  const hsnTotals = useMemo(
    () =>
      sumRows(hsnRows, [
        'total_quantity',
        'taxable_value',
        'cgst_amount',
        'sgst_amount',
        'igst_amount',
        'total_tax',
        'total_value',
      ]),
    [hsnRows],
  );

  const creditNoteTotals = useMemo(
    () =>
      sumRows(creditNoteRows, [
        'subtotal',
        'cgst_amount',
        'sgst_amount',
        'igst_amount',
        'total_tax',
        'total_amount',
      ]),
    [creditNoteRows],
  );

  const ageingTotals = useMemo(
    () =>
      sumRows(ageingData.rows, [
        'open_invoices',
        'bucket_0_30',
        'bucket_31_60',
        'bucket_61_90',
        'bucket_90_plus',
        'total_outstanding',
      ]),
    [ageingData.rows],
  );

  const gstTotals = useMemo(
    () =>
      sumRows(gstRows, [
        'invoice_count',
        'total_taxable_value',
        'total_cgst',
        'total_sgst',
        'total_igst',
        'total_gst_collected',
        'gross_revenue',
        'total_collected',
        'total_outstanding',
      ]),
    [gstRows],
  );

  const customerTotals = useMemo(
    () =>
      sumRows(customerRows, [
        'invoice_count',
        'taxable_value',
        'total_gst',
        'total_billed',
        'total_paid',
        'outstanding_balance',
      ]),
    [customerRows],
  );

  const productTotals = useMemo(
    () => sumRows(productRows, ['units_sold', 'taxable_sales', 'total_gst', 'total_revenue']),
    [productRows],
  );

  return (
    <div className="page-stack">
      {/* Month Picker & Date Range Filter */}
      <div className="card toolbar">
        <div className="toolbar-filters">
          <label className="filter-label" htmlFor="rep-month">
            Month:
            <input
              id="rep-month"
              type="month"
              className="filter-select"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                if (e.target.value) {
                  setFromDate('');
                  setToDate('');
                }
              }}
            />
          </label>
          <span className="muted-text">or</span>
          <label className="filter-label" htmlFor="rep-from">
            From:
            <input
              id="rep-from"
              type="date"
              className="filter-select"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                if (e.target.value) setMonth('');
              }}
            />
          </label>
          <label className="filter-label" htmlFor="rep-to">
            To:
            <input
              id="rep-to"
              type="date"
              className="filter-select"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                if (e.target.value) setMonth('');
              }}
            />
          </label>
          {(month || fromDate || toDate) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setMonth('');
                setFromDate('');
                setToDate('');
              }}
            >
              Clear Filter
            </button>
          )}
        </div>
        <div className="muted-text">
          {month
            ? `Showing GST period ${month}`
            : fromDate || toDate
              ? `Range: ${fromDate || 'Start'} to ${toDate || 'Present'}`
              : 'Showing all periods'}
        </div>
      </div>

      {/* Highlighted Net GST Payable Card */}
      <div className="kpi-card-primary net-gst-highlight">
        <div>
          <div className="card-label">
            Net GST Payable {month ? `(${month})` : '(Selected Period)'}
          </div>
          <div className="card-value" style={{ fontSize: '28px' }}>
            {formatCurrency(gstr3bSummary.total_net_tax_payable)}
          </div>
          <div className="cell-sub" style={{ marginTop: '4px' }}>
            Output Tax {formatCurrency(gstr3bSummary.total_output_tax)} (after credit notes) − ITC{' '}
            {formatCurrency(gstr3bSummary.total_itc)}
          </div>
        </div>

        <div className="net-gst-breakdown">
          <div className="net-gst-metric">
            <div className="net-gst-metric-label">Net Outward Taxable</div>
            <div className="net-gst-metric-value">
              {formatCurrency(gstr3bSummary.net_outward_taxable)}
            </div>
          </div>
          <div className="net-gst-metric">
            <div className="net-gst-metric-label">Net CGST Payable</div>
            <div className="net-gst-metric-value">
              {formatCurrency(gstr3bSummary.net_cgst_payable)}
            </div>
          </div>
          <div className="net-gst-metric">
            <div className="net-gst-metric-label">Net SGST Payable</div>
            <div className="net-gst-metric-value">
              {formatCurrency(gstr3bSummary.net_sgst_payable)}
            </div>
          </div>
          <div className="net-gst-metric">
            <div className="net-gst-metric-label">Net IGST Payable</div>
            <div className="net-gst-metric-value">
              {formatCurrency(gstr3bSummary.net_igst_payable)}
            </div>
          </div>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="report-tabs" role="tablist" aria-label="GST and Financial Reports">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`report-tab ${activeTab === tab.id ? 'report-tab-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* Tab 1: GSTR-3B Summary */}
      {activeTab === 'gstr3b' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>GSTR-3B Monthly Summary</h3>
              <div className="cell-sub">
                Outward taxable value and output tax (net of credit notes), ITC from purchases, and
                net tax payable per tax head
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={gstr3bData.rows.length === 0 || downloadingId === 'gstr3b'}
              onClick={() =>
                handleDownloadCsv('/reports/gstr3b-summary', 'gstr3b-summary.csv', 'gstr3b')
              }
            >
              {downloadingId === 'gstr3b' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading GSTR-3B summary...</div>
          ) : gstr3bData.rows.length === 0 ? (
            <div className="table-empty">No GSTR-3B activity found for the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Inv / CN / Pur</th>
                    <th className="text-right">Net Outward Taxable</th>
                    <th className="text-right">Output CGST</th>
                    <th className="text-right">Output SGST</th>
                    <th className="text-right">Output IGST</th>
                    <th className="text-right">Total Output Tax</th>
                    <th className="text-right">Total ITC</th>
                    <th className="text-right">Net CGST</th>
                    <th className="text-right">Net SGST</th>
                    <th className="text-right">Net IGST</th>
                    <th className="text-right">Net GST Payable</th>
                  </tr>
                </thead>
                <tbody>
                  {gstr3bData.rows.map((row) => (
                    <tr key={row.billing_month}>
                      <td className="cell-strong">{row.billing_month}</td>
                      <td>
                        {row.invoice_count} / {row.credit_note_count} / {row.purchase_count}
                      </td>
                      <td className="text-right">{formatCurrency(row.net_outward_taxable)}</td>
                      <td className="text-right">{formatCurrency(row.output_cgst)}</td>
                      <td className="text-right">{formatCurrency(row.output_sgst)}</td>
                      <td className="text-right">{formatCurrency(row.output_igst)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_output_tax)}
                      </td>
                      <td className="text-right">{formatCurrency(row.total_itc)}</td>
                      <td className="text-right">{formatCurrency(row.net_cgst_payable)}</td>
                      <td className="text-right">{formatCurrency(row.net_sgst_payable)}</td>
                      <td className="text-right">{formatCurrency(row.net_igst_payable)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_net_tax_payable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td>
                      {gstr3bTotals.invoice_count} / {gstr3bTotals.credit_note_count} /{' '}
                      {gstr3bTotals.purchase_count}
                    </td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.net_outward_taxable)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.output_cgst)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.output_sgst)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.output_igst)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.total_output_tax)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.total_itc)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.net_cgst_payable)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.net_sgst_payable)}</td>
                    <td className="text-right">{formatCurrency(gstr3bTotals.net_igst_payable)}</td>
                    <td className="text-right">
                      {formatCurrency(gstr3bTotals.total_net_tax_payable)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: GSTR-1 B2B */}
      {activeTab === 'gstr1-b2b' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>GSTR-1 B2B Invoices (Registered Customers)</h3>
              <div className="cell-sub">
                Rate-wise taxable value and tax breakdown for customers with GSTIN
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={b2bRows.length === 0 || downloadingId === 'gstr1-b2b'}
              onClick={() => handleDownloadCsv('/reports/gstr1-b2b', 'gstr1-b2b.csv', 'gstr1-b2b')}
            >
              {downloadingId === 'gstr1-b2b' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading GSTR-1 B2B report...</div>
          ) : b2bRows.length === 0 ? (
            <div className="table-empty">No B2B invoices match the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>GSTIN &amp; Customer</th>
                    <th>Invoice No &amp; Date</th>
                    <th>Place of Supply</th>
                    <th className="text-right">Rate</th>
                    <th className="text-right">Taxable Value</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">IGST</th>
                    <th className="text-right">Total Tax</th>
                    <th className="text-right">Rate Value</th>
                  </tr>
                </thead>
                <tbody>
                  {b2bRows.map((row) => (
                    <tr key={`${row.invoice_id}-${row.gst_rate}`}>
                      <td>
                        <span className="mono-chip">{row.gstin}</span>
                        <div className="cell-sub">{row.company_name}</div>
                      </td>
                      <td>
                        <div className="cell-strong">{row.invoice_number}</div>
                        <div className="cell-sub">{row.invoice_date}</div>
                      </td>
                      <td>{row.place_of_supply}</td>
                      <td className="text-right">{Number(row.gst_rate)}%</td>
                      <td className="text-right">{formatCurrency(row.taxable_value)}</td>
                      <td className="text-right">{formatCurrency(row.cgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.sgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.igst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.total_tax)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.rate_invoice_value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>Total ({b2bRows.length} rate-wise rows)</td>
                    <td className="text-right">{formatCurrency(b2bTotals.taxable_value)}</td>
                    <td className="text-right">{formatCurrency(b2bTotals.cgst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2bTotals.sgst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2bTotals.igst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2bTotals.total_tax)}</td>
                    <td className="text-right">{formatCurrency(b2bTotals.rate_invoice_value)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 3: GSTR-1 B2C */}
      {activeTab === 'gstr1-b2c' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>GSTR-1 B2C Summary (Unregistered Customers)</h3>
              <div className="cell-sub">
                Supplies without customer GSTIN grouped by place of supply (state) and GST slab rate
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={b2cRows.length === 0 || downloadingId === 'gstr1-b2c'}
              onClick={() => handleDownloadCsv('/reports/gstr1-b2c', 'gstr1-b2c.csv', 'gstr1-b2c')}
            >
              {downloadingId === 'gstr1-b2c' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading GSTR-1 B2C report...</div>
          ) : b2cRows.length === 0 ? (
            <div className="table-empty">No B2C supplies match the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Place of Supply</th>
                    <th>Supply Type</th>
                    <th className="text-right">Rate</th>
                    <th className="text-right">Invoices</th>
                    <th className="text-right">Taxable Value</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">IGST</th>
                    <th className="text-right">Total Tax</th>
                    <th className="text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody>
                  {b2cRows.map((row) => (
                    <tr key={`${row.state_code}-${row.supply_type}-${row.gst_rate}`}>
                      <td className="cell-strong">{row.place_of_supply}</td>
                      <td>{row.supply_type}</td>
                      <td className="text-right">{Number(row.gst_rate)}%</td>
                      <td className="text-right">{row.invoice_count}</td>
                      <td className="text-right">{formatCurrency(row.taxable_value)}</td>
                      <td className="text-right">{formatCurrency(row.cgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.sgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.igst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.total_tax)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Total</td>
                    <td className="text-right">{b2cTotals.invoice_count}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.taxable_value)}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.cgst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.sgst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.igst_amount)}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.total_tax)}</td>
                    <td className="text-right">{formatCurrency(b2cTotals.total_value)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 4: HSN Summary */}
      {activeTab === 'hsn' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>HSN-wise Outward Supplies Summary</h3>
              <div className="cell-sub">
                HSN code, description, UQC unit, quantity, taxable value, and CGST/SGST/IGST breakdown
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={hsnRows.length === 0 || downloadingId === 'hsn'}
              onClick={() => handleDownloadCsv('/reports/hsn-summary', 'hsn-summary.csv', 'hsn')}
            >
              {downloadingId === 'hsn' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading HSN summary...</div>
          ) : hsnRows.length === 0 ? (
            <div className="table-empty">No HSN records match the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>HSN Code</th>
                    <th>Description</th>
                    <th>UQC</th>
                    <th className="text-right">GST %</th>
                    <th className="text-right">Total Qty</th>
                    <th className="text-right">Taxable Value</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">IGST</th>
                    <th className="text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody>
                  {hsnRows.map((row) => (
                    <tr key={`${row.hsn_code}-${row.uqc_unit}-${row.gst_rate}`}>
                      <td>
                        <span className="mono-chip">{row.hsn_code}</span>
                      </td>
                      <td className="cell-strong">{row.description}</td>
                      <td>{row.uqc_unit}</td>
                      <td className="text-right">{Number(row.gst_rate)}%</td>
                      <td className="text-right cell-strong">{row.total_quantity}</td>
                      <td className="text-right">{formatCurrency(row.taxable_value)}</td>
                      <td className="text-right">{formatCurrency(row.cgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.sgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.igst_amount)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>Total</td>
                    <td className="text-right">{hsnTotals.total_quantity}</td>
                    <td className="text-right">{formatCurrency(hsnTotals.taxable_value)}</td>
                    <td className="text-right">{formatCurrency(hsnTotals.cgst_amount)}</td>
                    <td className="text-right">{formatCurrency(hsnTotals.sgst_amount)}</td>
                    <td className="text-right">{formatCurrency(hsnTotals.igst_amount)}</td>
                    <td className="text-right">{formatCurrency(hsnTotals.total_value)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 5: Credit Notes Register */}
      {activeTab === 'credit-notes' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>Credit Notes Register</h3>
              <div className="cell-sub">
                Sales returns / post-supply adjustments deducted from output GST in GSTR-3B
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={creditNoteRows.length === 0 || downloadingId === 'credit-notes'}
              onClick={() =>
                handleDownloadCsv(
                  '/reports/credit-notes',
                  'credit-notes-register.csv',
                  'credit-notes',
                )
              }
            >
              {downloadingId === 'credit-notes' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading credit notes register...</div>
          ) : creditNoteRows.length === 0 ? (
            <div className="table-empty">No credit notes found for the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Credit Note</th>
                    <th>Original Invoice</th>
                    <th>Customer</th>
                    <th>Reason</th>
                    <th className="text-right">Taxable Value</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">IGST</th>
                    <th className="text-right">Total Tax</th>
                    <th className="text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody>
                  {creditNoteRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="cell-strong">{row.credit_note_number}</div>
                        <div className="cell-sub">{row.note_date}</div>
                      </td>
                      <td>
                        <div className="cell-strong">{row.invoice_number}</div>
                        <div className="cell-sub">{row.invoice_date}</div>
                      </td>
                      <td>
                        <div className="cell-strong">{row.customer_name}</div>
                        <div className="cell-sub">
                          {row.gstin} · {row.place_of_supply}
                        </div>
                      </td>
                      <td>{row.reason}</td>
                      <td className="text-right">{formatCurrency(row.subtotal)}</td>
                      <td className="text-right">{formatCurrency(row.cgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.sgst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.igst_amount)}</td>
                      <td className="text-right">{formatCurrency(row.total_tax)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>Total ({creditNoteRows.length} credit notes)</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.subtotal)}</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.cgst_amount)}</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.sgst_amount)}</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.igst_amount)}</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.total_tax)}</td>
                    <td className="text-right">{formatCurrency(creditNoteTotals.total_amount)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 6: Receivables Ageing */}
      {activeTab === 'ageing' && (
        <section className="card table-card">
          <div className="card-header-bar">
            <div>
              <h3>Receivables Ageing Report</h3>
              <div className="cell-sub">
                Unpaid &amp; partial invoice balances (net of credit notes) grouped into 0–30, 31–60,
                61–90, and 90+ days overdue
                {ageingData.asOfDate ? ` as of ${ageingData.asOfDate}` : ''}
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary"
              disabled={ageingData.rows.length === 0 || downloadingId === 'ageing'}
              onClick={() =>
                handleDownloadCsv('/reports/receivables-ageing', 'receivables-ageing.csv', 'ageing')
              }
            >
              {downloadingId === 'ageing' ? 'Downloading...' : 'Download CSV'}
            </button>
          </div>

          {loading ? (
            <div className="table-empty">Loading receivables ageing...</div>
          ) : ageingData.rows.length === 0 ? (
            <div className="table-empty">No outstanding receivables match the selected filter.</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th className="text-right">Open Invoices</th>
                    <th className="text-right">Max Overdue (Days)</th>
                    <th className="text-right">0–30 Days</th>
                    <th className="text-right">31–60 Days</th>
                    <th className="text-right">61–90 Days</th>
                    <th className="text-right">90+ Days</th>
                    <th className="text-right">Total Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {ageingData.rows.map((row) => (
                    <tr key={row.customer_id}>
                      <td>
                        <div className="cell-strong">{row.customer_name}</div>
                        <div className="cell-sub">{row.company_name}</div>
                      </td>
                      <td>{row.phone}</td>
                      <td className="text-right">{row.open_invoices}</td>
                      <td className="text-right">{row.max_days_overdue}</td>
                      <td className="text-right">{formatCurrency(row.bucket_0_30)}</td>
                      <td className="text-right">{formatCurrency(row.bucket_31_60)}</td>
                      <td className="text-right">{formatCurrency(row.bucket_61_90)}</td>
                      <td className="text-right">{formatCurrency(row.bucket_90_plus)}</td>
                      <td className="text-right cell-strong">
                        {formatCurrency(row.total_outstanding)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>Total</td>
                    <td className="text-right">{ageingTotals.open_invoices}</td>
                    <td />
                    <td className="text-right">{formatCurrency(ageingTotals.bucket_0_30)}</td>
                    <td className="text-right">{formatCurrency(ageingTotals.bucket_31_60)}</td>
                    <td className="text-right">{formatCurrency(ageingTotals.bucket_61_90)}</td>
                    <td className="text-right">{formatCurrency(ageingTotals.bucket_90_plus)}</td>
                    <td className="text-right">{formatCurrency(ageingTotals.total_outstanding)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tab 7: Original Sales & Monthly Overview Reports */}
      {activeTab === 'overview' && (
        <>
          <section className="card table-card">
            <div className="card-header-bar">
              <div>
                <h3>Monthly GST Summary (v_monthly_gst)</h3>
                <div className="cell-sub">
                  Taxable value, CGST, SGST, IGST, and collection per month (net of credit notes)
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={gstRows.length === 0 || downloadingId === 'gst-summary'}
                onClick={() =>
                  handleDownloadCsv('/reports/gst-summary', 'monthly-gst-summary.csv', 'gst-summary')
                }
              >
                {downloadingId === 'gst-summary' ? 'Downloading...' : 'Download CSV'}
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
                      <th className="text-right">Invoices</th>
                      <th className="text-right">Taxable Value</th>
                      <th className="text-right">CGST</th>
                      <th className="text-right">SGST</th>
                      <th className="text-right">IGST</th>
                      <th className="text-right">Total GST</th>
                      <th className="text-right">Gross Revenue</th>
                      <th className="text-right">Collected</th>
                      <th className="text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstRows.map((row) => (
                      <tr key={row.billing_month}>
                        <td className="cell-strong">{row.billing_month}</td>
                        <td className="text-right">{row.invoice_count}</td>
                        <td className="text-right">{formatCurrency(row.total_taxable_value)}</td>
                        <td className="text-right">{formatCurrency(row.total_cgst)}</td>
                        <td className="text-right">{formatCurrency(row.total_sgst)}</td>
                        <td className="text-right">{formatCurrency(row.total_igst)}</td>
                        <td className="text-right cell-strong">
                          {formatCurrency(row.total_gst_collected)}
                        </td>
                        <td className="text-right cell-strong">
                          {formatCurrency(row.gross_revenue)}
                        </td>
                        <td className="text-right">{formatCurrency(row.total_collected)}</td>
                        <td className="text-right">{formatCurrency(row.total_outstanding)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      <td className="text-right">{gstTotals.invoice_count}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_taxable_value)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_cgst)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_sgst)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_igst)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_gst_collected)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.gross_revenue)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_collected)}</td>
                      <td className="text-right">{formatCurrency(gstTotals.total_outstanding)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <section className="card table-card">
            <div className="card-header-bar">
              <div>
                <h3>Customer-wise Sales Report</h3>
                <div className="cell-sub">
                  Billed value, GST breakdown, and outstanding balance per customer
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={customerRows.length === 0 || downloadingId === 'customer-sales'}
                onClick={() =>
                  handleDownloadCsv(
                    '/reports/customer-sales',
                    'customer-wise-sales.csv',
                    'customer-sales',
                  )
                }
              >
                {downloadingId === 'customer-sales' ? 'Downloading...' : 'Download CSV'}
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
                      <th className="text-right">Invoices</th>
                      <th className="text-right">Taxable</th>
                      <th className="text-right">GST</th>
                      <th className="text-right">Total Billed</th>
                      <th className="text-right">Paid</th>
                      <th className="text-right">Outstanding</th>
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
                        <td className="text-right">{row.invoice_count}</td>
                        <td className="text-right">{formatCurrency(row.taxable_value)}</td>
                        <td className="text-right">{formatCurrency(row.total_gst)}</td>
                        <td className="text-right cell-strong">
                          {formatCurrency(row.total_billed)}
                        </td>
                        <td className="text-right">{formatCurrency(row.total_paid)}</td>
                        <td className="text-right">{formatCurrency(row.outstanding_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}>Total</td>
                      <td className="text-right">{customerTotals.invoice_count}</td>
                      <td className="text-right">{formatCurrency(customerTotals.taxable_value)}</td>
                      <td className="text-right">{formatCurrency(customerTotals.total_gst)}</td>
                      <td className="text-right">{formatCurrency(customerTotals.total_billed)}</td>
                      <td className="text-right">{formatCurrency(customerTotals.total_paid)}</td>
                      <td className="text-right">
                        {formatCurrency(customerTotals.outstanding_balance)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <section className="card table-card">
            <div className="card-header-bar">
              <div>
                <h3>Product-wise Sales Report</h3>
                <div className="cell-sub">
                  Units sold, taxable revenue, GST, and gross revenue per product
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={productRows.length === 0 || downloadingId === 'product-sales'}
                onClick={() =>
                  handleDownloadCsv(
                    '/reports/product-sales',
                    'product-wise-sales.csv',
                    'product-sales',
                  )
                }
              >
                {downloadingId === 'product-sales' ? 'Downloading...' : 'Download CSV'}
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
                      <th className="text-right">GST %</th>
                      <th className="text-right">Units Sold</th>
                      <th className="text-right">Taxable Sales</th>
                      <th className="text-right">Total GST</th>
                      <th className="text-right">Total Revenue</th>
                      <th className="text-right">Current Stock</th>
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
                        <td className="text-right">{Number(row.gst_rate)}%</td>
                        <td className="text-right cell-strong">{row.units_sold}</td>
                        <td className="text-right">{formatCurrency(row.taxable_sales)}</td>
                        <td className="text-right">{formatCurrency(row.total_gst)}</td>
                        <td className="text-right cell-strong">
                          {formatCurrency(row.total_revenue)}
                        </td>
                        <td className="text-right">{row.current_stock}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>Total</td>
                      <td className="text-right">{productTotals.units_sold}</td>
                      <td className="text-right">{formatCurrency(productTotals.taxable_sales)}</td>
                      <td className="text-right">{formatCurrency(productTotals.total_gst)}</td>
                      <td className="text-right">{formatCurrency(productTotals.total_revenue)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default ReportsPage;
