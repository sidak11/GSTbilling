import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';

const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
  CANCELLED: 'badge-muted',
};

const formatCurrency = (n) => `₹${Number(n || 0).toFixed(2)}`;
const formatDate = (v) => (v ? String(v).slice(0, 10) : '—');

const InvoiceDetailPage = () => {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/invoices/${id}`)
      .then((res) => {
        if (active) setData(res.data?.data || null);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load invoice.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="card">
        <div className="table-empty">Loading invoice details...</div>
      </div>
    );
  }

  if (error || !data?.invoice) {
    return (
      <div className="page-stack">
        <Link to="/invoices" className="btn-secondary" style={{ width: 'fit-content' }}>
          &larr; Back to Invoices
        </Link>
        <div className="alert-error">{error || 'Invoice not found.'}</div>
      </div>
    );
  }

  const { invoice, items, payments, business } = data;
  const isInterstate = invoice.supply_type === 'INTER_STATE';

  const handleDownloadPdf = async () => {
    setDownloadError('');
    setDownloading(true);
    try {
      const res = await api.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${invoice.invoice_number}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      let message = 'Failed to download PDF.';
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.message) message = parsed.message;
        } catch {
          // Fallback to default message
        }
      } else if (err.response?.data?.message) {
        message = err.response.data.message;
      }
      setDownloadError(message);
    } finally {
      setDownloading(false);
    }
  };

  const handleCancelInvoice = async () => {
    setCancelError('');
    setCancelling(true);
    try {
      const res = await api.patch(`/invoices/${id}/cancel`);
      if (res.data?.data) {
        setData(res.data.data);
      }
      setCancelOpen(false);
    } catch (err) {
      setCancelError(err.response?.data?.message || 'Failed to cancel invoice.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <Link to="/invoices" className="btn-secondary">
          &larr; Back to Invoices
        </Link>
        <div className="toolbar-actions">
          <span className="badge badge-neutral">
            {isInterstate ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
          </span>
          <span className={`badge ${STATUS_BADGE_MAP[invoice.status] || 'badge-muted'}`}>
            {invoice.status}
          </span>
          {invoice.status !== 'CANCELLED' && (
            <button
              type="button"
              className="btn-secondary btn-danger-outline"
              onClick={() => {
                setCancelError('');
                setCancelOpen(true);
              }}
            >
              Cancel Invoice
            </button>
          )}
          <button
            type="button"
            className="btn-primary btn-auto"
            onClick={handleDownloadPdf}
            disabled={downloading}
          >
            {downloading ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {downloadError && <div className="alert-error">{downloadError}</div>}

      <section className="card">
        <div className="detail-header">
          <div>
            <h2>{invoice.invoice_number}</h2>
            <p className="muted-text">
              Invoice Date: {formatDate(invoice.invoice_date)} &middot; Due Date:{' '}
              {formatDate(invoice.due_date)} &middot; Created by: {invoice.created_by_name}
            </p>
          </div>
          <div className="detail-amount-box">
            <div className="card-label">Grand Total</div>
            <div className="card-value">{formatCurrency(invoice.total_amount)}</div>
          </div>
        </div>

        <div className="detail-parties">
          <div>
            <div className="card-label">Billed By (Seller)</div>
            <div className="cell-strong">{business?.business_name}</div>
            <div className="muted-text">GSTIN: {business?.gstin}</div>
            <div className="muted-text">
              {business?.address}, {business?.city}, {business?.state} ({business?.state_code}) -{' '}
              {business?.pincode}
            </div>
          </div>
          <div>
            <div className="card-label">Billed To (Customer)</div>
            <div className="cell-strong">
              {invoice.customer_name}
              {invoice.customer_company ? ` (${invoice.customer_company})` : ''}
            </div>
            <div className="muted-text">
              GSTIN: {invoice.customer_gstin || 'Unregistered (B2C)'}
            </div>
            <div className="muted-text">
              {invoice.customer_address}, {invoice.customer_city}, {invoice.customer_state} (
              {invoice.customer_state_code}) - {invoice.customer_pincode}
            </div>
          </div>
        </div>
      </section>

      <section className="card table-card">
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>HSN</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Taxable</th>
                <th>GST %</th>
                {isInterstate ? (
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
              {items.map((item) => (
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
                  <td>{formatCurrency(item.unit_price)}</td>
                  <td>{formatCurrency(item.taxable_amount)}</td>
                  <td>{Number(item.gst_rate)}%</td>
                  {isInterstate ? (
                    <td>{formatCurrency(item.igst_amount)}</td>
                  ) : (
                    <>
                      <td>{formatCurrency(item.cgst_amount)}</td>
                      <td>{formatCurrency(item.sgst_amount)}</td>
                    </>
                  )}
                  <td className="text-right cell-strong">{formatCurrency(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="detail-bottom-grid">
        <section className="card">
          <h3 className="section-title">Payments Recorded</h3>
          {payments.length === 0 ? (
            <p className="muted-text">No payments recorded for this invoice yet.</p>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td>{formatDate(p.payment_date)}</td>
                      <td>{p.payment_method}</td>
                      <td>{p.reference_number || '—'}</td>
                      <td className="text-right cell-strong">{formatCurrency(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h3 className="section-title">Tax &amp; Balance Summary</h3>
          <div className="summary-rows">
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{formatCurrency(invoice.subtotal)}</span>
            </div>
            {isInterstate ? (
              <div className="summary-row">
                <span>IGST</span>
                <span>{formatCurrency(invoice.igst_amount)}</span>
              </div>
            ) : (
              <>
                <div className="summary-row">
                  <span>CGST</span>
                  <span>{formatCurrency(invoice.cgst_amount)}</span>
                </div>
                <div className="summary-row">
                  <span>SGST</span>
                  <span>{formatCurrency(invoice.sgst_amount)}</span>
                </div>
              </>
            )}
            {Number(invoice.discount_amount) > 0 && (
              <div className="summary-row">
                <span>Discount</span>
                <span>-{formatCurrency(invoice.discount_amount)}</span>
              </div>
            )}
            <div className="summary-row summary-grand-total">
              <span>Grand Total</span>
              <span>{formatCurrency(invoice.total_amount)}</span>
            </div>
            <div className="summary-row">
              <span>Paid Amount</span>
              <span>{formatCurrency(invoice.paid_amount)}</span>
            </div>
            <div className="summary-row">
              <span>Balance Due</span>
              <strong>{formatCurrency(invoice.balance_due)}</strong>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDeleteModal
        open={cancelOpen}
        title={`Cancel ${invoice.invoice_number}`}
        message={`Cancelling this invoice will mark its status as CANCELLED and restore all item quantities back to product stock.${
          Number(invoice.paid_amount) > 0
            ? ` Note: ₹${Number(invoice.paid_amount).toFixed(2)} in payments is already recorded against this invoice.`
            : ''
        }`}
        error={cancelError}
        deleting={cancelling}
        confirmLabel="Confirm Cancel"
        pendingLabel="Cancelling..."
        cancelLabel="Keep Invoice"
        onConfirm={handleCancelInvoice}
        onCancel={() => {
          setCancelError('');
          setCancelOpen(false);
        }}
      />
    </div>
  );
};

export default InvoiceDetailPage;
