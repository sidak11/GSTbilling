import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';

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
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const [cnModalOpen, setCnModalOpen] = useState(false);
  const [cnReason, setCnReason] = useState('');
  const [cnNoteDate, setCnNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cnQuantities, setCnQuantities] = useState({});
  const [cnError, setCnError] = useState('');
  const [cnSaving, setCnSaving] = useState(false);

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');

  const loadInvoice = useCallback(async () => {
    const res = await api.get(`/invoices/${id}`);
    setData(res.data?.data || null);
  }, [id]);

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

  const { invoice, items, payments, credit_notes: creditNotes = [], business, smtp_configured: smtpConfigured } = data;
  const isInterstate = invoice.supply_type === 'INTER_STATE';
  const hasReturnableItems = items.some(
    (item) => Number(item.quantity) - Number(item.returned_qty || 0) > 0,
  );
  const canCreateCreditNote = invoice.status !== 'CANCELLED' && hasReturnableItems;
  const canCancelInvoice =
    isAdmin &&
    invoice.status !== 'CANCELLED' &&
    Number(invoice.paid_amount || 0) === 0 &&
    Number(invoice.credit_notes_total || 0) === 0;

  const rawPhoneDigits = String(invoice.customer_phone || '').replace(/\D/g, '');
  const waPhone = rawPhoneDigits.length === 10 ? `91${rawPhoneDigits}` : rawPhoneDigits;
  const waMessageLines = [
    `Hello ${invoice.customer_name || 'Customer'},`,
    `GST Invoice ${invoice.invoice_number} from ${business?.business_name || 'us'} dated ${formatDate(invoice.invoice_date)}.`,
    `Total: ₹${Number(invoice.total_amount || 0).toFixed(2)} | Balance Due: ₹${Number(invoice.balance_due || 0).toFixed(2)}.`,
  ];
  if (business?.upi_id && Number(invoice.balance_due || 0) > 0) {
    waMessageLines.push(`UPI ID: ${business.upi_id}`);
  }
  const whatsappUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(waMessageLines.join(' '))}`;

  const openEmailModal = () => {
    setEmailTo(invoice.customer_email || '');
    setEmailError('');
    setEmailSuccess('');
    setEmailModalOpen(true);
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess('');

    if (!emailTo.trim()) {
      setEmailError('Recipient email address is required.');
      return;
    }

    setEmailSending(true);
    try {
      const res = await api.post(`/invoices/${id}/email`, { email: emailTo.trim() });
      setEmailSuccess(res.data?.message || `Invoice emailed to ${emailTo.trim()}.`);
      setEmailModalOpen(false);
    } catch (err) {
      setEmailError(err.response?.data?.message || 'Failed to send invoice email.');
    } finally {
      setEmailSending(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadError('');
    setDownloading(true);
    try {
      const res = await api.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${String(invoice.invoice_number || 'invoice').replace(/[\\/]/g, '-')}.pdf`;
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

  const openCreditNoteModal = () => {
    const initialQty = {};
    items.forEach((item) => {
      initialQty[item.id] = 0;
    });
    setCnQuantities(initialQty);
    setCnReason('');
    setCnNoteDate(new Date().toISOString().slice(0, 10));
    setCnError('');
    setCnModalOpen(true);
  };

  const handleCreateCreditNote = async (e) => {
    e.preventDefault();
    setCnError('');

    if (!cnReason.trim()) {
      setCnError('Please provide a reason for the credit note.');
      return;
    }

    const selectedItems = items
      .map((item) => ({
        invoice_item_id: item.id,
        quantity: Number.parseInt(cnQuantities[item.id] || 0, 10) || 0,
        remaining: Number(item.quantity) - Number(item.returned_qty || 0),
        product_name: item.product_name,
      }))
      .filter((entry) => entry.quantity > 0);

    if (selectedItems.length === 0) {
      setCnError('Enter a return quantity greater than 0 for at least one line item.');
      return;
    }

    const invalidLine = selectedItems.find((entry) => entry.quantity > entry.remaining);
    if (invalidLine) {
      setCnError(
        `Cannot return ${invalidLine.quantity} of "${invalidLine.product_name}" (remaining: ${invalidLine.remaining}).`,
      );
      return;
    }

    setCnSaving(true);
    try {
      await api.post('/credit-notes', {
        invoice_id: invoice.id,
        reason: cnReason.trim(),
        note_date: cnNoteDate || undefined,
        items: selectedItems.map((entry) => ({
          invoice_item_id: entry.invoice_item_id,
          quantity: entry.quantity,
        })),
      });
      setCnModalOpen(false);
      await loadInvoice();
    } catch (err) {
      setCnError(err.response?.data?.message || 'Failed to create credit note.');
    } finally {
      setCnSaving(false);
    }
  };

  return (
    <div className="page-stack invoice-print-sheet">
      <div className="toolbar no-print">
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
          {canCreateCreditNote && (
            <button
              type="button"
              className="btn-secondary"
              onClick={openCreditNoteModal}
            >
              Create Credit Note
            </button>
          )}
          {canCancelInvoice && (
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
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
          >
            Share on WhatsApp
          </a>
          {Boolean(smtpConfigured) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={openEmailModal}
            >
              Email Invoice
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => window.print()}
          >
            Print
          </button>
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

      {downloadError && <div className="alert-error no-print">{downloadError}</div>}
      {emailSuccess && <div className="alert-success no-print">{emailSuccess}</div>}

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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {business?.logo && (
                <img
                  src={business.logo}
                  alt={business.business_name}
                  style={{ maxHeight: 40, borderRadius: 4 }}
                />
              )}
              <div className="cell-strong">{business?.business_name}</div>
            </div>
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
                <th>Discount</th>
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
                  <td>
                    {Number(item.discount_amount) > 0
                      ? `-${formatCurrency(item.discount_amount)}`
                      : formatCurrency(0)}
                  </td>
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
            {Number(invoice.discount_amount) > 0 && (
              <>
                <div className="summary-row">
                  <span>Subtotal (Before Discount)</span>
                  <span>
                    {formatCurrency(
                      Number(invoice.subtotal || 0) + Number(invoice.discount_amount || 0),
                    )}
                  </span>
                </div>
                <div className="summary-row">
                  <span>Discount</span>
                  <span>-{formatCurrency(invoice.discount_amount)}</span>
                </div>
              </>
            )}
            <div className="summary-row">
              <span>Taxable value after discount</span>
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
            <div className="summary-row summary-grand-total">
              <span>Grand Total</span>
              <span>{formatCurrency(invoice.total_amount)}</span>
            </div>
            {Number(invoice.credit_notes_total) > 0 && (
              <div className="summary-row">
                <span>Credit Notes</span>
                <span>-{formatCurrency(invoice.credit_notes_total)}</span>
              </div>
            )}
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

      {creditNotes.length > 0 && (
        <section className="card table-card">
          <div className="card-header-bar">
            <h3>Credit Notes Issued</h3>
          </div>
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Credit Note #</th>
                  <th>Date</th>
                  <th>Reason</th>
                  <th>Issued By</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td>
                      <Link to={`/credit-notes?id=${cn.id}`} className="cell-strong link-primary">
                        {cn.credit_note_number}
                      </Link>
                    </td>
                    <td>{formatDate(cn.note_date)}</td>
                    <td>{cn.reason}</td>
                    <td>{cn.created_by_name}</td>
                    <td className="text-right cell-strong">{formatCurrency(cn.total_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(business?.bank_details || business?.terms_and_conditions || business?.upi_id) && (
        <section className="card invoice-print-footer">
          <div className="detail-parties">
            <div>
              {business?.bank_details && (
                <>
                  <div className="card-label">Bank Details</div>
                  <div className="muted-text" style={{ whiteSpace: 'pre-line' }}>
                    {business.bank_details}
                  </div>
                </>
              )}
              {business?.upi_id && Number(invoice.balance_due || 0) > 0 && (
                <div className="muted-text" style={{ marginTop: 6 }}>
                  UPI ID: <strong>{business.upi_id}</strong>
                </div>
              )}
            </div>
            <div>
              {business?.terms_and_conditions && (
                <>
                  <div className="card-label">Terms &amp; Conditions</div>
                  <div className="muted-text" style={{ whiteSpace: 'pre-line' }}>
                    {business.terms_and_conditions}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {emailModalOpen && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-invoice-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="email-invoice-title">Email {invoice.invoice_number}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setEmailModalOpen(false)}
                disabled={emailSending}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSendEmail} noValidate>
              <div className="modal-body">
                {emailError && <div className="alert-error">{emailError}</div>}
                <div className="form-group">
                  <label htmlFor="email-recipient">Recipient Email *</label>
                  <input
                    id="email-recipient"
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="customer@example.com"
                    required
                  />
                </div>
                <p className="muted-text" style={{ marginTop: 10, fontSize: 13 }}>
                  The generated GST Tax Invoice PDF will be sent as an attachment.
                </p>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEmailModalOpen(false)}
                  disabled={emailSending}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={emailSending}>
                  {emailSending ? 'Sending...' : 'Send Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cnModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-credit-note-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="create-credit-note-title">
                Create Credit Note &middot; {invoice.invoice_number}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setCnModalOpen(false)}
                disabled={cnSaving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateCreditNote} noValidate>
              <div className="modal-body">
                {cnError && <div className="alert-error">{cnError}</div>}

                <div className="form-grid" style={{ marginBottom: 14 }}>
                  <div className="form-group">
                    <label htmlFor="cn-date">Note Date *</label>
                    <input
                      id="cn-date"
                      type="date"
                      value={cnNoteDate}
                      onChange={(e) => setCnNoteDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cn-reason">Reason *</label>
                    <input
                      id="cn-reason"
                      type="text"
                      maxLength={255}
                      placeholder="e.g. Damaged units / Goods returned"
                      value={cnReason}
                      onChange={(e) => setCnReason(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Billed</th>
                        <th>Returned</th>
                        <th>Remaining</th>
                        <th style={{ width: 110 }}>Return Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const returned = Number(item.returned_qty || 0);
                        const remaining = Number(item.quantity) - returned;
                        return (
                          <tr key={item.id}>
                            <td>
                              <div className="cell-strong">{item.product_name}</div>
                              <div className="cell-sub">{item.gst_rate}% GST</div>
                            </td>
                            <td>{item.quantity}</td>
                            <td>{returned}</td>
                            <td>{remaining}</td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                max={remaining}
                                step="1"
                                className="qty-input"
                                disabled={remaining <= 0}
                                value={cnQuantities[item.id] ?? 0}
                                onChange={(e) =>
                                  setCnQuantities((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                aria-label={`Return quantity for ${item.product_name}`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setCnModalOpen(false)}
                  disabled={cnSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={cnSaving}>
                  {cnSaving ? 'Issuing Credit Note...' : 'Issue Credit Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
