import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';

const PAYMENT_MODES = ['UPI', 'BANK_TRANSFER', 'CASH', 'CARD', 'CHEQUE'];

const STATUS_BADGE_MAP = {
  PAID: 'badge-success',
  PARTIAL: 'badge-warning',
  UNPAID: 'badge-danger',
  CANCELLED: 'badge-muted',
};

const formatCurrency = (n) => `₹${Number(n || 0).toFixed(2)}`;
const formatDate = (v) => (v ? String(v).slice(0, 10) : '—');

const PaymentsPage = () => {
  const [outstanding, setOutstanding] = useState([]);
  const [payments, setPayments] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [modeFilter, setModeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('UPI');
  const [paidOn, setPaidOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (activeModeFilter = '', targetPage = 1) => {
    setLoading(true);
    setPageError('');
    try {
      const payParams = { page: targetPage, limit: 20 };
      if (activeModeFilter) payParams.mode = activeModeFilter;
      const [outRes, payRes] = await Promise.all([
        api.get('/payments/outstanding'),
        api.get('/payments', { params: payParams }),
      ]);
      setOutstanding(outRes.data?.data?.outstanding || []);
      setPayments(payRes.data?.data?.payments || []);
      setPagination(
        payRes.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load payment records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const payParams = { page, limit: 20 };
    if (modeFilter) payParams.mode = modeFilter;
    Promise.all([
      api.get('/payments/outstanding'),
      api.get('/payments', { params: payParams }),
    ])
      .then(([outRes, payRes]) => {
        if (!active) return;
        setOutstanding(outRes.data?.data?.outstanding || []);
        setPayments(payRes.data?.data?.payments || []);
        setPagination(
          payRes.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
        );
      })
      .catch((err) => {
        if (active) {
          setPageError(err.response?.data?.message || 'Failed to load payment records.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [modeFilter, page]);

  const openPaymentModal = (inv) => {
    setSelectedInvoice(inv);
    setAmount(Number(inv.balance_due).toFixed(2));
    setMode('UPI');
    setPaidOn(new Date().toISOString().slice(0, 10));
    setReferenceNumber('');
    setNotes('');
    setFormError('');
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setFormError('');

    const numAmount = Number(amount);
    const due = Number(selectedInvoice.balance_due);

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setFormError('Payment amount must be greater than zero.');
      return;
    }

    if (numAmount > due) {
      setFormError(`Amount cannot exceed the remaining due balance (${formatCurrency(due)}).`);
      return;
    }

    if (!paidOn) {
      setFormError('Payment date is required.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/payments', {
        invoice_id: selectedInvoice.invoice_id,
        amount: numAmount,
        mode,
        paid_on: paidOn,
        reference_number: referenceNumber.trim() || null,
        notes: notes.trim() || null,
      });
      setSelectedInvoice(null);
      await loadData(modeFilter, page);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  const totalDue = outstanding.reduce((sum, inv) => sum + Number(inv.balance_due || 0), 0);

  return (
    <div className="page-stack">
      {pageError && <div className="alert-error">{pageError}</div>}

      <section className="grid-cards">
        <div className="card">
          <div className="card-label">Open Invoices</div>
          <div className="card-value">{outstanding.length}</div>
        </div>
        <div className="card">
          <div className="card-label">Total Outstanding Receivables</div>
          <div className="card-value">{formatCurrency(totalDue)}</div>
        </div>
        <div className="card">
          <div className="card-label">Recorded Transactions</div>
          <div className="card-value">{pagination.total}</div>
        </div>
      </section>

      <section className="card table-card">
        <div className="card-header-bar">
          <h3>Outstanding Dues</h3>
        </div>
        {loading ? (
          <div className="table-empty">Loading outstanding dues...</div>
        ) : outstanding.length === 0 ? (
          <div className="table-empty">All invoices are settled. No outstanding dues.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Date / Due Date</th>
                  <th>Customer</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Balance Due</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {outstanding.map((inv) => (
                  <tr key={inv.invoice_id}>
                    <td>
                      <Link to={`/invoices/${inv.invoice_id}`} className="cell-strong link-primary">
                        {inv.invoice_number}
                      </Link>
                    </td>
                    <td>
                      <div>{formatDate(inv.invoice_date)}</div>
                      <div className="cell-sub">Due: {formatDate(inv.due_date)}</div>
                    </td>
                    <td>
                      <div className="cell-strong">{inv.customer_name}</div>
                      {inv.customer_company && (
                        <div className="cell-sub">{inv.customer_company}</div>
                      )}
                    </td>
                    <td>{formatCurrency(inv.total_amount)}</td>
                    <td>{formatCurrency(inv.paid_amount)}</td>
                    <td className="cell-strong">{formatCurrency(inv.balance_due)}</td>
                    <td>
                      <span className={`badge ${STATUS_BADGE_MAP[inv.status] || 'badge-muted'}`}>
                        {inv.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn-primary btn-sm btn-auto"
                        onClick={() => openPaymentModal(inv)}
                      >
                        Record Payment
                      </button>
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
      </section>

      <section className="card table-card">
        <div className="card-header-bar">
          <h3>Payment History</h3>
          <select
            className="filter-select"
            value={modeFilter}
            onChange={(e) => {
              setModeFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter payments by mode"
          >
            <option value="">All Modes</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {m.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="table-empty">Loading payment history...</div>
        ) : payments.length === 0 ? (
          <div className="table-empty">No payments recorded yet.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Paid On</th>
                  <th>Invoice #</th>
                  <th>Customer</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th>Amount</th>
                  <th>Invoice Status</th>
                  <th>Recorded By</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td>{formatDate(pay.paid_on)}</td>
                    <td>
                      <Link to={`/invoices/${pay.invoice_id}`} className="cell-strong link-primary">
                        {pay.invoice_number}
                      </Link>
                    </td>
                    <td>
                      <div className="cell-strong">{pay.customer_name}</div>
                      {pay.customer_company && (
                        <div className="cell-sub">{pay.customer_company}</div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-neutral">{pay.mode}</span>
                    </td>
                    <td>{pay.reference_number || <span className="cell-sub">—</span>}</td>
                    <td className="cell-strong">{formatCurrency(pay.amount)}</td>
                    <td>
                      <span
                        className={`badge ${STATUS_BADGE_MAP[pay.invoice_status] || 'badge-muted'}`}
                      >
                        {pay.invoice_status}
                      </span>
                    </td>
                    <td>{pay.recorded_by_name}</td>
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
      </section>

      {selectedInvoice && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-payment-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="record-payment-title">
                Record Payment &middot; {selectedInvoice.invoice_number}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setSelectedInvoice(null)}
                disabled={saving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleRecordPayment} noValidate>
              <div className="modal-body">
                <div className="payment-due-banner">
                  <div>
                    <div className="cell-sub">Customer</div>
                    <div className="cell-strong">{selectedInvoice.customer_name}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="cell-sub">Balance Due</div>
                    <div className="cell-strong">{formatCurrency(selectedInvoice.balance_due)}</div>
                  </div>
                </div>

                {formError && <div className="alert-error">{formError}</div>}

                <div className="login-form">
                  <div className="form-group">
                    <label htmlFor="pay-amount">Amount (&#8377;) *</label>
                    <input
                      id="pay-amount"
                      type="number"
                      min="0.01"
                      max={selectedInvoice.balance_due}
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="pay-mode">Payment Mode *</label>
                    <select
                      id="pay-mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value)}
                      required
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m.replace('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="pay-date">Paid On *</label>
                    <input
                      id="pay-date"
                      type="date"
                      value={paidOn}
                      onChange={(e) => setPaidOn(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="pay-ref">Reference Number</label>
                    <input
                      id="pay-ref"
                      type="text"
                      placeholder="UTR / UPI Ref / Cheque #"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="pay-notes">Notes</label>
                    <input
                      id="pay-notes"
                      type="text"
                      placeholder="Optional notes"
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
                  onClick={() => setSelectedInvoice(null)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentsPage;
