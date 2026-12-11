import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { ALLOWED_GST_RATES } from '../utils/validators';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const formatCurrency = (n) => `₹${round2(n).toFixed(2)}`;

const NewPurchasePage = () => {
  const navigate = useNavigate();

  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [business, setBusiness] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ product_id: '', quantity: 1, unit_cost: '', gst_rate: '18' }]);

  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get('/suppliers', { params: { limit: 100 } }),
      api.get('/products', { params: { limit: 100 } }),
      api.get('/invoices/business-settings'),
    ])
      .then(([supRes, prodRes, bizRes]) => {
        if (!active) return;
        const loadedSuppliers = supRes.data?.data?.suppliers || [];
        const loadedProducts = prodRes.data?.data?.products || [];
        const loadedBiz = bizRes.data?.data?.business || null;

        setSuppliers(loadedSuppliers);
        setProducts(loadedProducts);
        setBusiness(loadedBiz);

        if (loadedSuppliers.length > 0) {
          setSupplierId(String(loadedSuppliers[0].id));
        }
        if (loadedProducts.length > 0) {
          const p0 = loadedProducts[0];
          setItems([
            {
              product_id: String(p0.id),
              quantity: 1,
              unit_cost: String(p0.purchase_price ?? '0'),
              gst_rate: String(Number(p0.gst_rate)),
            },
          ]);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err.response?.data?.message || 'Failed to load purchase prerequisites.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => String(s.id) === String(supplierId)) || null,
    [suppliers, supplierId],
  );

  const productMap = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(String(p.id), p));
    return map;
  }, [products]);

  const isInterstate = useMemo(() => {
    if (!business || !selectedSupplier) return false;
    return String(business.state_code) !== String(selectedSupplier.state_code);
  }, [business, selectedSupplier]);

  const preview = useMemo(() => {
    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    const linePreviews = items.map((row) => {
      const product = productMap.get(String(row.product_id));
      const qty = Math.max(0, Number.parseInt(row.quantity, 10) || 0);
      const cost = Number(row.unit_cost);
      const rate = Number(row.gst_rate);

      if (!product || qty <= 0 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(rate)) {
        return { taxable: 0, cgst: 0, sgst: 0, igst: 0, lineTotal: 0 };
      }

      const taxable = round2(cost * qty);
      const cgst = isInterstate ? 0 : round2((taxable * rate) / 200);
      const sgst = isInterstate ? 0 : round2((taxable * rate) / 200);
      const igst = isInterstate ? round2((taxable * rate) / 100) : 0;
      const lineTotal = round2(taxable + cgst + sgst + igst);

      subtotal = round2(subtotal + taxable);
      cgstTotal = round2(cgstTotal + cgst);
      sgstTotal = round2(sgstTotal + sgst);
      igstTotal = round2(igstTotal + igst);

      return { taxable, cgst, sgst, igst, lineTotal };
    });

    const totalTax = round2(cgstTotal + sgstTotal + igstTotal);
    const grandTotal = round2(subtotal + totalTax);

    return { linePreviews, subtotal, cgstTotal, sgstTotal, igstTotal, totalTax, grandTotal };
  }, [items, productMap, isInterstate]);

  const handleItemChange = (index, field, value) => {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (field === 'product_id') {
          const prod = productMap.get(String(value));
          return {
            ...row,
            product_id: value,
            unit_cost: prod ? String(prod.purchase_price ?? '0') : row.unit_cost,
            gst_rate: prod ? String(Number(prod.gst_rate)) : row.gst_rate,
          };
        }
        return { ...row, [field]: value };
      }),
    );
  };

  const addItemRow = () => {
    const p0 = products[0];
    setItems((prev) => [
      ...prev,
      {
        product_id: p0 ? String(p0.id) : '',
        quantity: 1,
        unit_cost: p0 ? String(p0.purchase_price ?? '0') : '',
        gst_rate: p0 ? String(Number(p0.gst_rate)) : '18',
      },
    ]);
  };

  const removeItemRow = (index) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!supplierId) {
      setSubmitError('Please select a supplier.');
      return;
    }
    if (!purchaseDate) {
      setSubmitError('Please select a purchase date.');
      return;
    }

    const validItems = items.map((row) => ({
      product_id: Number(row.product_id),
      quantity: Number(row.quantity),
      unit_cost: Number(row.unit_cost),
      gst_rate: Number(row.gst_rate),
    }));

    if (
      validItems.some(
        (it) =>
          !it.product_id ||
          !Number.isInteger(it.quantity) ||
          it.quantity <= 0 ||
          !Number.isFinite(it.unit_cost) ||
          it.unit_cost < 0 ||
          !ALLOWED_GST_RATES.includes(it.gst_rate),
      )
    ) {
      setSubmitError('Each item must have a product, positive quantity, valid unit cost, and GST slab.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/purchases', {
        supplier_id: Number(supplierId),
        purchase_date: purchaseDate,
        supplier_invoice_no: supplierInvoiceNo.trim() || null,
        notes: notes.trim() || null,
        items: validItems,
      });

      const createdId = res.data?.data?.purchase?.id;
      navigate(createdId ? `/purchases/${createdId}` : '/purchases', { replace: true });
    } catch (err) {
      setSubmitError(err.response?.data?.message || 'Failed to record purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="table-empty">Loading purchase form...</div>
      </div>
    );
  }

  if (loadError) {
    return <div className="alert-error">{loadError}</div>;
  }

  return (
    <div className="page-stack">
      <div className="toolbar">
        <Link to="/purchases" className="btn-secondary">
          &larr; Back to Purchases
        </Link>
        {selectedSupplier && business && (
          <div className={`badge ${isInterstate ? 'badge-warning' : 'badge-success'}`}>
            {isInterstate
              ? `Inter-State Purchase (${selectedSupplier.state_code} → ${business.state_code}) · IGST ITC`
              : `Intra-State Purchase (${selectedSupplier.state_code} → ${business.state_code}) · CGST + SGST ITC`}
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
            <h3 className="section-title">Purchase Details</h3>
            <div className="form-grid">
              <div className="form-group form-group-full">
                <label htmlFor="pur-supplier">Supplier *</label>
                <select
                  id="pur-supplier"
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  required
                >
                  <option value="">Select supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.state} [{s.state_code}]
                      {s.gstin ? ` · ${s.gstin}` : ' · Unregistered'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="pur-date">Purchase Date *</label>
                <input
                  id="pur-date"
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="pur-bill-no">Supplier Invoice #</label>
                <input
                  id="pur-bill-no"
                  type="text"
                  maxLength={50}
                  placeholder="e.g. TSD/26-27/401"
                  value={supplierInvoiceNo}
                  onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                />
              </div>

              <div className="form-group form-group-full">
                <label htmlFor="pur-notes">Notes</label>
                <input
                  id="pur-notes"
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
                Purchased Items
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
                    <th style={{ width: 90 }}>Qty</th>
                    <th style={{ width: 120 }}>Unit Cost (&#8377;)</th>
                    <th style={{ width: 95 }}>GST %</th>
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
                      <tr key={index}>
                        <td>
                          <select
                            className="line-select"
                            value={row.product_id}
                            onChange={(e) => handleItemChange(index, 'product_id', e.target.value)}
                            required
                          >
                            <option value="">Select product</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) · Stock: {p.stock_qty}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            className="qty-input"
                            value={row.quantity}
                            onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                            required
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="qty-input"
                            value={row.unit_cost}
                            onChange={(e) => handleItemChange(index, 'unit_cost', e.target.value)}
                            required
                          />
                        </td>
                        <td>
                          <select
                            className="filter-select"
                            value={row.gst_rate}
                            onChange={(e) => handleItemChange(index, 'gst_rate', e.target.value)}
                          >
                            {ALLOWED_GST_RATES.map((rate) => (
                              <option key={rate} value={rate}>
                                {rate}%
                              </option>
                            ))}
                          </select>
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
          <h3 className="section-title">Purchase ITC Preview</h3>
          <div className="summary-rows">
            <div className="summary-row">
              <span>Supply Type</span>
              <strong>{isInterstate ? 'Inter-State' : 'Intra-State'}</strong>
            </div>
            <div className="summary-row">
              <span>Taxable Value</span>
              <span>{formatCurrency(preview.subtotal)}</span>
            </div>
            {isInterstate ? (
              <div className="summary-row">
                <span>IGST (ITC)</span>
                <span>{formatCurrency(preview.igstTotal)}</span>
              </div>
            ) : (
              <>
                <div className="summary-row">
                  <span>CGST (ITC)</span>
                  <span>{formatCurrency(preview.cgstTotal)}</span>
                </div>
                <div className="summary-row">
                  <span>SGST (ITC)</span>
                  <span>{formatCurrency(preview.sgstTotal)}</span>
                </div>
              </>
            )}
            <div className="summary-row">
              <span>Total Input Tax</span>
              <span>{formatCurrency(preview.totalTax)}</span>
            </div>
            <div className="summary-divider" />
            <div className="summary-row summary-grand-total">
              <span>Grand Total</span>
              <span>{formatCurrency(preview.grandTotal)}</span>
            </div>
          </div>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Saving Purchase...' : 'Record Purchase'}
          </button>
        </aside>
      </form>
    </div>
  );
};

export default NewPurchasePage;
