import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const formatCurrency = (n) => `₹${round2(n).toFixed(2)}`;

const NewInvoicePage = () => {
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ product_id: '', quantity: 1 }]);

  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get('/customers', { params: { limit: 100 } }),
      api.get('/products', { params: { limit: 100 } }),
      api.get('/invoices/business-settings'),
    ])
      .then(([custRes, prodRes, bizRes]) => {
        if (!active) return;
        const loadedCustomers = custRes.data?.data?.customers || [];
        const loadedProducts = (prodRes.data?.data?.products || []).filter((p) => p.is_active);
        const loadedBiz = bizRes.data?.data?.business || null;

        setCustomers(loadedCustomers);
        setProducts(loadedProducts);
        setBusiness(loadedBiz);

        if (loadedCustomers.length > 0) {
          setCustomerId(String(loadedCustomers[0].id));
        }
        if (loadedProducts.length > 0) {
          setItems([{ product_id: String(loadedProducts[0].id), quantity: 1 }]);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err.response?.data?.message || 'Failed to load invoice prerequisites.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(customerId)) || null,
    [customers, customerId],
  );

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const isInterstate = useMemo(() => {
    if (!business || !selectedCustomer) return false;
    return String(business.state_code) !== String(selectedCustomer.state_code);
  }, [business, selectedCustomer]);

  const preview = useMemo(() => {
    let preDiscountSubtotal = 0;
    let lastValidIndex = -1;

    const drafts = items.map((row, idx) => {
      const product = productMap.get(String(row.product_id));
      const qty = Math.max(0, Number.parseInt(row.quantity, 10) || 0);

      if (!product || qty <= 0) {
        return {
          product: product || null,
          quantity: qty,
          unitPrice: 0,
          gstRate: 0,
          grossAmount: 0,
          valid: false,
        };
      }

      const unitPrice = round2(product.selling_price);
      const gstRate = round2(product.gst_rate);
      const grossAmount = round2(unitPrice * qty);
      preDiscountSubtotal = round2(preDiscountSubtotal + grossAmount);
      lastValidIndex = idx;

      return {
        product,
        quantity: qty,
        unitPrice,
        gstRate,
        grossAmount,
        valid: true,
      };
    });

    const rawDiscount = Math.max(0, round2(Number(discountAmount) || 0));
    const discountExceedsSubtotal = rawDiscount > preDiscountSubtotal;
    const effectiveDiscount = discountExceedsSubtotal ? preDiscountSubtotal : rawDiscount;

    let allocatedDiscount = 0;
    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    const linePreviews = drafts.map((draft, idx) => {
      if (!draft.valid) {
        return {
          product: draft.product,
          quantity: draft.quantity,
          unitPrice: 0,
          gstRate: 0,
          lineDiscount: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          lineTotal: 0,
          exceedsStock: false,
        };
      }

      let lineDiscount = 0;
      if (effectiveDiscount > 0 && preDiscountSubtotal > 0) {
        if (idx === lastValidIndex) {
          lineDiscount = round2(effectiveDiscount - allocatedDiscount);
        } else {
          const rawShare = round2((draft.grossAmount / preDiscountSubtotal) * effectiveDiscount);
          lineDiscount = Math.min(
            draft.grossAmount,
            Math.max(0, rawShare),
            round2(effectiveDiscount - allocatedDiscount),
          );
          allocatedDiscount = round2(allocatedDiscount + lineDiscount);
        }
      }

      const taxable = round2(draft.grossAmount - lineDiscount);
      const cgst = isInterstate ? 0 : round2((taxable * draft.gstRate) / 200);
      const sgst = isInterstate ? 0 : round2((taxable * draft.gstRate) / 200);
      const igst = isInterstate ? round2((taxable * draft.gstRate) / 100) : 0;
      const lineTotal = round2(taxable + cgst + sgst + igst);

      subtotal = round2(subtotal + taxable);
      cgstTotal = round2(cgstTotal + cgst);
      sgstTotal = round2(sgstTotal + sgst);
      igstTotal = round2(igstTotal + igst);

      return {
        product: draft.product,
        quantity: draft.quantity,
        unitPrice: draft.unitPrice,
        gstRate: draft.gstRate,
        lineDiscount,
        taxable,
        cgst,
        sgst,
        igst,
        lineTotal,
        exceedsStock: draft.quantity > draft.product.stock_qty,
      };
    });

    const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
    const grandTotal = round2(subtotal + totalTax);

    return {
      linePreviews,
      preDiscountSubtotal,
      subtotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      totalTax,
      discount: rawDiscount,
      discountExceedsSubtotal,
      grandTotal,
    };
  }, [items, productMap, isInterstate, discountAmount]);

  const handleItemChange = (index, field, value) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  };

  const addItemRow = () => {
    const defaultProductId = products[0]?.id ? String(products[0].id) : '';
    setItems((prev) => [...prev, { product_id: defaultProductId, quantity: 1 }]);
  };

  const removeItemRow = (index) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!customerId) {
      setSubmitError('Please select a customer.');
      return;
    }

    if (!invoiceDate) {
      setSubmitError('Please select an invoice date.');
      return;
    }

    const validItems = items.map((row) => ({
      product_id: Number(row.product_id),
      quantity: Number(row.quantity),
    }));

    if (validItems.some((it) => !it.product_id || !Number.isInteger(it.quantity) || it.quantity <= 0)) {
      setSubmitError('Each item must have a selected product and a positive whole quantity.');
      return;
    }

    const discount = round2(Number(discountAmount || 0));
    if (!Number.isFinite(discount) || discount < 0) {
      setSubmitError('Discount must be a non-negative amount.');
      return;
    }
    if (discount > preview.preDiscountSubtotal) {
      setSubmitError('Discount cannot exceed total pre-discount taxable value.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/invoices', {
        customer_id: Number(customerId),
        invoice_date: invoiceDate,
        due_date: dueDate || null,
        discount_amount: discount,
        notes: notes.trim() || null,
        items: validItems,
      });

      const createdId = res.data?.data?.invoice?.id;
      navigate(createdId ? `/invoices/${createdId}` : '/invoices', { replace: true });
    } catch (err) {
      setSubmitError(err.response?.data?.message || 'Failed to create invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="table-empty">Loading invoice form...</div>
      </div>
    );
  }

  if (loadError) {
    return <div className="alert-error">{loadError}</div>;
  }

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div>
          <Link to="/invoices" className="btn-secondary">
            &larr; Back to Invoices
          </Link>
        </div>
        {selectedCustomer && business && (
          <div className={`badge ${isInterstate ? 'badge-warning' : 'badge-success'}`}>
            {isInterstate
              ? `Inter-State Supply (${business.state_code} → ${selectedCustomer.state_code}) · IGST`
              : `Intra-State Supply (${business.state_code} → ${selectedCustomer.state_code}) · CGST + SGST`}
          </div>
        )}
      </div>

      {submitError && (
        <div className="alert-error" role="alert">
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="invoice-layout">
        <div className="page-stack">
          <section className="card">
            <h3 className="section-title">Invoice Details</h3>
            <div className="form-grid">
              <div className="form-group form-group-full">
                <label htmlFor="inv-customer">Customer *</label>
                <select
                  id="inv-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                >
                  <option value="">Select customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.company_name ? ` (${c.company_name})` : ''} — {c.state} [{c.state_code}]
                      {c.gstin ? ` · ${c.gstin}` : ' · B2C'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="inv-date">Invoice Date *</label>
                <input
                  id="inv-date"
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="inv-due-date">Due Date</label>
                <input
                  id="inv-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="inv-discount">Invoice Discount (&#8377;)</label>
                <input
                  id="inv-discount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                />
                {preview.discountExceedsSubtotal && (
                  <div className="cell-error">
                    Discount cannot exceed pre-discount subtotal ({formatCurrency(preview.preDiscountSubtotal)}).
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="inv-notes">Notes</label>
                <input
                  id="inv-notes"
                  type="text"
                  placeholder="Optional remarks"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="toolbar" style={{ marginBottom: 14 }}>
              <h3 className="section-title" style={{ marginBottom: 0 }}>
                Line Items
              </h3>
              <button type="button" className="btn-secondary" onClick={addItemRow}>
                + Add Item
              </button>
            </div>

            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ width: 100 }}>Qty</th>
                    <th>Rate</th>
                    <th>Discount</th>
                    <th>Taxable</th>
                    <th>{isInterstate ? 'IGST' : 'CGST + SGST'}</th>
                    <th>Line Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, index) => {
                    const line = preview.linePreviews[index];
                    return (
                      <tr key={index} className={line.exceedsStock ? 'row-danger' : ''}>
                        <td>
                          <select
                            className="line-select"
                            value={row.product_id}
                            onChange={(e) => handleItemChange(index, 'product_id', e.target.value)}
                            aria-label={`Product for row ${index + 1}`}
                            required
                          >
                            <option value="">Select product</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) — ₹{Number(p.selling_price).toFixed(2)} · Stock:{' '}
                                {p.stock_qty}
                              </option>
                            ))}
                          </select>
                          {line.exceedsStock && (
                            <div className="cell-error">
                              Requested qty exceeds available stock ({line.product?.stock_qty}).
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            className="qty-input"
                            value={row.quantity}
                            onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                            aria-label={`Quantity for row ${index + 1}`}
                            required
                          />
                        </td>
                        <td>
                          <div>{formatCurrency(line.unitPrice)}</div>
                          <div className="cell-sub">{line.gstRate}% GST</div>
                        </td>
                        <td>
                          {line.lineDiscount > 0 ? `-${formatCurrency(line.lineDiscount)}` : formatCurrency(0)}
                        </td>
                        <td>{formatCurrency(line.taxable)}</td>
                        <td>
                          {isInterstate ? (
                            <div>{formatCurrency(line.igst)}</div>
                          ) : (
                            <div className="cell-sub" style={{ color: 'var(--text)' }}>
                              {formatCurrency(line.cgst)} + {formatCurrency(line.sgst)}
                            </div>
                          )}
                        </td>
                        <td className="cell-strong">{formatCurrency(line.lineTotal)}</td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => removeItemRow(index)}
                            disabled={items.length === 1}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="card invoice-summary-card">
          <h3 className="section-title">Live Totals Preview</h3>

          <div className="summary-rows">
            <div className="summary-row">
              <span>Supply Type</span>
              <strong>{isInterstate ? 'Inter-State' : 'Intra-State'}</strong>
            </div>
            {preview.discount > 0 && (
              <>
                <div className="summary-row">
                  <span>Subtotal (Before Discount)</span>
                  <span>{formatCurrency(preview.preDiscountSubtotal)}</span>
                </div>
                <div className="summary-row">
                  <span>Discount</span>
                  <span>-{formatCurrency(preview.discount)}</span>
                </div>
              </>
            )}
            <div className="summary-row">
              <span>Taxable value after discount</span>
              <span>{formatCurrency(preview.subtotal)}</span>
            </div>

            {isInterstate ? (
              <div className="summary-row">
                <span>IGST Total</span>
                <span>{formatCurrency(preview.igstTotal)}</span>
              </div>
            ) : (
              <>
                <div className="summary-row">
                  <span>CGST Total</span>
                  <span>{formatCurrency(preview.cgstTotal)}</span>
                </div>
                <div className="summary-row">
                  <span>SGST Total</span>
                  <span>{formatCurrency(preview.sgstTotal)}</span>
                </div>
              </>
            )}

            <div className="summary-row">
              <span>Total Tax</span>
              <span>{formatCurrency(preview.totalTax)}</span>
            </div>

            <div className="summary-divider" />

            <div className="summary-row summary-grand-total">
              <span>Grand Total</span>
              <span>{formatCurrency(preview.grandTotal)}</span>
            </div>
          </div>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Creating Invoice...' : 'Create Invoice'}
          </button>
        </aside>
      </form>
    </div>
  );
};

export default NewInvoicePage;
