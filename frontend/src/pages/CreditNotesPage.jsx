import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api/axios';

const formatCurrency = (n) => `₹${Number(n || 0).toFixed(2)}`;
const formatDate = (v) => (v ? String(v).slice(0, 10) : '—');

const CreditNotesPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [creditNotes, setCreditNotes] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const fetchCreditNotes = useCallback(async (query = '', targetPage = 1) => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page: targetPage, limit: 20 };
      if (query.trim()) params.search = query.trim();
      const res = await api.get('/credit-notes', { params });
      setCreditNotes(res.data?.data?.credit_notes || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load credit notes.');
    } finally {
      setLoading(false);
    }
  }, []);

  const openDetail = useCallback(async (id) => {
    setDetailLoading(true);
    setDetailError('');
    try {
      const res = await api.get(`/credit-notes/${id}`);
      setDetail(res.data?.data || null);
    } catch (err) {
      setDetailError(err.response?.data?.message || 'Failed to load credit note details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCreditNotes(search, page);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, page, fetchCreditNotes]);

  const selectedId = searchParams.get('id');

  useEffect(() => {
    if (!selectedId) return undefined;
    let active = true;
    api
      .get(`/credit-notes/${selectedId}`)
      .then((res) => {
        if (active) {
          setDetail(res.data?.data || null);
          setDetailError('');
        }
      })
      .catch((err) => {
        if (active) {
          setDetailError(err.response?.data?.message || 'Failed to load credit note details.');
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const handleSelectCreditNote = (id) => {
    setSearchParams({ id: String(id) });
    openDetail(id);
  };

  const handleCloseDetail = () => {
    setDetail(null);
    setDetailError('');
    if (searchParams.get('id')) {
      setSearchParams({});
    }
  };

  const handleDownloadPdf = async (cn) => {
    setDownloading(true);
    setDetailError('');
    try {
      const res = await api.get(`/credit-notes/${cn.id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${String(cn.credit_note_number || 'credit-note').replace(/[\\/]/g, '-')}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDetailError(err.response?.data?.message || 'Failed to download credit note PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const totalCredited = creditNotes.reduce((sum, cn) => sum + Number(cn.total_amount || 0), 0);

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search credit note #, invoice #, or customer..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search credit notes"
          />
        </div>
        <Link to="/invoices" className="btn-secondary">
          Browse Invoices
        </Link>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <section className="grid-cards">
        <div className="card">
          <div className="card-label">Total Credit Notes</div>
          <div className="card-value">{pagination.total}</div>
        </div>
        <div className="card">
          <div className="card-label">Total Credited Value</div>
          <div className="card-value">{formatCurrency(totalCredited)}</div>
        </div>
      </section>

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading credit notes...</div>
        ) : creditNotes.length === 0 ? (
          <div className="table-empty">
            No credit notes issued yet. Open an invoice to issue a credit note.
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Credit Note #</th>
                  <th>Date</th>
                  <th>Original Invoice</th>
                  <th>Customer</th>
                  <th>Reason</th>
                  <th>Taxable</th>
                  <th>GST</th>
                  <th>Total Credit</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td>
                      <button
                        type="button"
                        className="link-primary"
                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontWeight: 600 }}
                        onClick={() => handleSelectCreditNote(cn.id)}
                      >
                        {cn.credit_note_number}
                      </button>
                      <div className="cell-sub">{cn.item_count} item(s)</div>
                    </td>
                    <td>{formatDate(cn.note_date)}</td>
                    <td>
                      <Link to={`/invoices/${cn.invoice_id}`} className="link-primary">
                        {cn.invoice_number}
                      </Link>
                    </td>
                    <td>
                      <div className="cell-strong">{cn.customer_name}</div>
                      {cn.customer_company && (
                        <div className="cell-sub">{cn.customer_company}</div>
                      )}
                    </td>
                    <td>{cn.reason}</td>
                    <td>{formatCurrency(cn.subtotal)}</td>
                    <td>{formatCurrency(cn.total_tax)}</td>
                    <td className="cell-strong">{formatCurrency(cn.total_amount)}</td>
                    <td className="text-right">
                      <div className="action-group">
                        <button
                          type="button"
                          className="btn-sm btn-secondary"
                          onClick={() => handleSelectCreditNote(cn.id)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-primary btn-auto"
                          onClick={() => handleDownloadPdf(cn)}
                        >
                          PDF
                        </button>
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

      {(detailLoading || detail || detailError) && (
        <section className="card">
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <h3 className="section-title" style={{ marginBottom: 0 }}>
              {detail?.credit_note
                ? `Credit Note Details · ${detail.credit_note.credit_note_number}`
                : 'Credit Note Details'}
            </h3>
            <div className="toolbar-actions">
              {detail?.credit_note && (
                <button
                  type="button"
                  className="btn-primary btn-sm btn-auto"
                  onClick={() => handleDownloadPdf(detail.credit_note)}
                  disabled={downloading}
                >
                  {downloading ? 'Generating PDF...' : 'Download PDF'}
                </button>
              )}
              <button type="button" className="btn-secondary btn-sm" onClick={handleCloseDetail}>
                Close
              </button>
            </div>
          </div>

          {detailError && <div className="alert-error">{detailError}</div>}

          {detailLoading ? (
            <div className="table-empty">Loading credit note details...</div>
          ) : detail?.credit_note ? (
            <div className="page-stack">
              <div className="detail-parties">
                <div>
                  <div className="card-label">Original Invoice</div>
                  <div className="cell-strong">
                    <Link to={`/invoices/${detail.credit_note.invoice_id}`} className="link-primary">
                      {detail.credit_note.invoice_number}
                    </Link>
                  </div>
                  <div className="muted-text">
                    Note Date: {formatDate(detail.credit_note.note_date)} &middot; Created by:{' '}
                    {detail.credit_note.created_by_name}
                  </div>
                  <div className="muted-text">Reason: {detail.credit_note.reason}</div>
                </div>
                <div>
                  <div className="card-label">Customer</div>
                  <div className="cell-strong">
                    {detail.credit_note.customer_name}
                    {detail.credit_note.customer_company
                      ? ` (${detail.credit_note.customer_company})`
                      : ''}
                  </div>
                  <div className="muted-text">
                    GSTIN: {detail.credit_note.customer_gstin || 'Unregistered (B2C)'}
                  </div>
                  <div className="muted-text">
                    Total Credit: <strong>{formatCurrency(detail.credit_note.total_amount)}</strong>
                  </div>
                </div>
              </div>

              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>HSN</th>
                      <th>Returned Qty</th>
                      <th>Taxable</th>
                      {detail.credit_note.supply_type === 'INTER_STATE' ? (
                        <th>IGST</th>
                      ) : (
                        <>
                          <th>CGST</th>
                          <th>SGST</th>
                        </>
                      )}
                      <th className="text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="cell-strong">{item.product_name}</div>
                          <div className="cell-sub">{item.sku}</div>
                        </td>
                        <td>
                          <span className="mono-chip">{item.hsn_code}</span>
                        </td>
                        <td>
                          {item.quantity} {item.unit}
                        </td>
                        <td>{formatCurrency(item.taxable_amount)}</td>
                        {detail.credit_note.supply_type === 'INTER_STATE' ? (
                          <td>{formatCurrency(item.igst_amount)}</td>
                        ) : (
                          <>
                            <td>{formatCurrency(item.cgst_amount)}</td>
                            <td>{formatCurrency(item.sgst_amount)}</td>
                          </>
                        )}
                        <td className="text-right cell-strong">
                          {formatCurrency(item.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
};

export default CreditNotesPage;
