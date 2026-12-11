import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/axios';

const PAYMENT_MODES = ['BANK_TRANSFER', 'UPI', 'CASH', 'CARD', 'CHEQUE'];
const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
};

const formatCurrency = (n) => `₹${Number(n || 0).toFixed(2)}`;
const formatDate = (v) => (v ? String(v).slice(0, 10) : '—');

const PurchaseDetailPage = () => {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('BANK_TRANSFER');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [payError, setPayError] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const loadPurchase = useCallback(async () => {
    const res = await api.get(`/purchases/${id}`);
    setData(res.data?.data || null);
  }, [id]);

  useEffect(() => {
    let active = true;
    api
      .get(`/purchases/${id}`)
      .then((res) => {
        if (active) setData(res.data?.data || null);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load purchase.');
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
        <div className="table-empty">Loading purchase details...</div>
      </div>
    );
  }

  if (error || !data?.purchase) {
    return (
      <div className="page-stack">
        <Link to="/purchases" className="btn-secondary" style={{ width: 'fit-content' }}>
          &larr; Back to Purchases
        </Link>
        <div className="alert-error">{error || 'Purchase not found.'}</div>
      </div>
    );
  }

  const { purchase, items, payments, business } = data;
  const isInterstate = purchase.supply_type === 'INTER_STATE';
  const balanceDue = Number(purchase.balance_due || 0);

  const openPaymentModal = () => {
    setAmount(balanceDue.toFixed(2));
    setPaymentMethod('BANK_TRANSFER');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReferenceNumber('');
    setNotes('');
    setPayError('');
    setPayOpen(true);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    setPayError('');
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setPayError('Payment amount must be greater than zero.');
      return;
    }
    if (numAmount > balanceDue) {
      setPayError(`Amount cannot exceed remaining balance (${formatCurrency(balanceDue)}).`);
      return;
    }

    setSavingPay(true);
    try {
      await api.post(`/purchases/${purchase.id}/payments`, {
        amount: numAmount,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        reference_number: referenceNumber.trim() || null,
        notes: notes.trim() || null,
      });
      setPayOpen(false);
      await loadPurchase();
    } catch (err) {
      setPayError(err.response?.data?.message || 'Failed to record supplier payment.');
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <Link to="/purchases" className="btn-secondary">
          &larr; Back to Purchases
        </Link>
        <div className="toolbar-actions">
          <span className="badge badge-neutral">
            {isInterstate ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
          </span>
          <span className={`badge ${STATUS_BADGE_MAP[purchase.status] || 'badge-muted'}`}>
            {purchase.status}
          </span>
          {balanceDue > 0 && (
            <button type="button" className="btn-primary btn-auto" onClick={openPaymentModal}>
              Record Supplier Payment
            </button>
          )}
        </div>
      </div>

      <section className="card">
        <div className="detail-header">
          <div>
            <h2>{purchase.purchase_number}</h2>
            <p className="muted-text">
              Purchase Date: {formatDate(purchase.purchase_date)} &middot; Supplier Bill:{' '}
              {purchase.supplier_invoice_no || '—'} &middot; Recorded by: {purchase.created_by_name}
            </p>
          </div>
          <div className="detail-amount-box">
            <div className="card-label">Grand Total</div>
            <div className="card-value">{formatCurrency(purchase.total_amount)}</div>
          </div>
        </div>

        <div className="detail-parties">
          <div>
            <div className="card-label">Supplier (Vendor)</div>
            <div className="cell-strong">{purchase.supplier_name}</div>
            <div className="muted-text">
              GSTIN: {purchase.supplier_gstin || 'Unregistered'}
            </div>
            <div className="muted-text">
              {purchase.supplier_address}, {purchase.supplier_city}, {purchase.supplier_state} (
              {purchase.supplier_state_code}) - {purchase.supplier_pincode}
            </div>
          </div>
          <div>
            <div className="card-label">Purchased By (Recipient)</div>
            <div className="cell-strong">{business?.business_name}</div>
            <div className="muted-text">GSTIN: {business?.gstin}</div>
            <div className="muted-text">
              {business?.address}, {business?.city}, {business?.state} ({business?.state_code}) -{' '}
              {business?.pincode}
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
                <th>Unit Cost</th>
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
                  <td>{formatCurrency(item.unit_cost)}</td>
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
          <h3 className="section-title">Supplier Payments</h3>
          {payments.length === 0 ? (
            <p className="muted-text">No payments recorded for this purchase yet.</p>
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
          <h3 className="section-title">Input Tax &amp; Balance Summary</h3>
          <div className="summary-rows">
            <div className="summary-row">
              <span>Taxable Value</span>
              <span>{formatCurrency(purchase.subtotal)}</span>
            </div>
            {isInterstate ? (
              <div className="summary-row">
                <span>IGST (ITC)</span>
                <span>{formatCurrency(purchase.igst_amount)}</span>
              </div>
            ) : (
              <>
                <div className="summary-row">
                  <span>CGST (ITC)</span>
                  <span>{formatCurrency(purchase.cgst_amount)}</span>
                </div>
                <div className="summary-row">
                  <span>SGST (ITC)</span>
                  <span>{formatCurrency(purchase.sgst_amount)}</span>
                </div>
              </>
            )}
            <div className="summary-row summary-grand-total">
              <span>Grand Total</span>
              <span>{formatCurrency(purchase.total_amount)}</span>
            </div>
            <div className="summary-row">
              <span>Paid Amount</span>
              <span>{formatCurrency(purchase.paid_amount)}</span>
            </div>
            <div className="summary-row">
              <span>Balance Payable</span>
              <strong>{formatCurrency(balanceDue)}</strong>
            </div>
          </div>
        </section>
      </div>

      {payOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supplier-pay-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="supplier-pay-title">Pay Supplier &middot; {purchase.purchase_number}</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPayOpen(false)}
                disabled={savingPay}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleRecordPayment} noValidate>
              <div className="modal-body">
                {payError && <div className="alert-error">{payError}</div>}

                <div className="login-form">
                  <div className="form-group">
                    <label htmlFor="sp-amount">Amount (&#8377;) *</label>
                    <input
                      id="sp-amount"
                      type="number"
                      min="0.01"
                      max={balanceDue}
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sp-mode">Payment Method *</label>
                    <select
                      id="sp-mode"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="sp-date">Payment Date *</label>
                    <input
                      id="sp-date"
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sp-ref">Reference Number</label>
                    <input
                      id="sp-ref"
                      type="text"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="sp-notes">Notes</label>
                    <input
                      id="sp-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPayOpen(false)}
                  disabled={savingPay}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={savingPay}>
                  {savingPay ? 'Saving...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchaseDetailPage;
