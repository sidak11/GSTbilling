import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';

const MOVEMENT_BADGES = {
  PURCHASE: 'badge-success',
  SALE: 'badge-warning',
  RETURN: 'badge-neutral',
  OPENING: 'badge-muted',
  ADJUSTMENT: 'badge-neutral',
};

const formatDateTime = (val) => {
  if (!val) return '—';
  return String(val).replace('T', ' ').slice(0, 16);
};

const InventoryPage = () => {
  const [products, setProducts] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [movements, setMovements] = useState([]);
  const [movementFilter, setMovementFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [purchaseError, setPurchaseError] = useState('');
  const [purchaseSuccess, setPurchaseSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchInventory = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const res = await api.get('/inventory');
      const data = res.data?.data || {};
      const loadedProducts = data.products || [];
      setProducts(loadedProducts);
      setLowStock(data.low_stock || []);
      setMovements(data.movements || []);
      if (loadedProducts.length > 0 && !productId) {
        setProductId(String(loadedProducts[0].id));
      }
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load inventory data.');
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    let active = true;
    api
      .get('/inventory')
      .then((res) => {
        if (!active) return;
        const data = res.data?.data || {};
        const loadedProducts = data.products || [];
        setProducts(loadedProducts);
        setLowStock(data.low_stock || []);
        setMovements(data.movements || []);
        if (loadedProducts.length > 0) {
          setProductId(String(loadedProducts[0].id));
        }
      })
      .catch((err) => {
        if (active) {
          setPageError(err.response?.data?.message || 'Failed to load inventory data.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleStockPurchase = async (e) => {
    e.preventDefault();
    setPurchaseError('');
    setPurchaseSuccess('');

    const pid = Number(productId);
    const qty = Number(quantity);

    if (!pid) {
      setPurchaseError('Please select a product.');
      return;
    }

    if (!Number.isInteger(qty) || qty <= 0) {
      setPurchaseError('Purchase quantity must be a positive whole number.');
      return;
    }

    if (unitCost !== '') {
      const cost = Number(unitCost);
      if (!Number.isFinite(cost) || cost < 0) {
        setPurchaseError('Unit cost must be a non-negative number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await api.post('/inventory/purchase', {
        product_id: pid,
        quantity: qty,
        unit_cost: unitCost === '' ? undefined : Number(unitCost),
        notes: notes.trim() || 'Stock purchase',
      });
      setPurchaseSuccess(res.data?.message || 'Stock purchase recorded.');
      setQuantity('10');
      setUnitCost('');
      setNotes('');
      await fetchInventory();
    } catch (err) {
      setPurchaseError(err.response?.data?.message || 'Failed to record stock purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRestock = (item) => {
    setProductId(String(item.product_id));
    setQuantity(String(Math.max(item.shortage_qty || 1, 10)));
    setUnitCost(String(item.purchase_price ?? ''));
    setNotes('Restock low-stock item');
    setPurchaseError('');
    setPurchaseSuccess('');
  };

  const visibleMovements = movementFilter
    ? movements.filter((m) => m.movement_type === movementFilter)
    : movements;

  return (
    <div className="page-stack">
      {pageError && <div className="alert-error">{pageError}</div>}

      {/* Low Stock Alerts (from v_low_stock) */}
      <section className="card">
        <div className="toolbar" style={{ marginBottom: lowStock.length > 0 ? 12 : 0 }}>
          <h3 className="section-title" style={{ marginBottom: 0 }}>
            Low Stock Alerts ({lowStock.length})
          </h3>
          <span className="muted-text">Powered by database view v_low_stock</span>
        </div>

        {loading ? (
          <div className="muted-text">Checking stock alerts...</div>
        ) : lowStock.length === 0 ? (
          <div className="muted-text">All active products are above their reorder levels.</div>
        ) : (
          <div className="alert-grid">
            {lowStock.map((item) => (
              <div
                key={item.product_id}
                className={`low-stock-tile ${
                  item.stock_status === 'OUT_OF_STOCK' ? 'tile-danger' : 'tile-warning'
                }`}
              >
                <div>
                  <div className="cell-strong">{item.product_name}</div>
                  <div className="cell-sub">
                    {item.sku} &middot; {item.category_name}
                  </div>
                  <div className="tile-metrics">
                    Stock: <strong>{item.stock_qty}</strong> / Reorder:{' '}
                    <strong>{item.reorder_level}</strong> (Shortage: {item.shortage_qty})
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-sm btn-secondary"
                  onClick={() => handleQuickRestock(item)}
                >
                  Restock
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="inventory-top-grid">
        {/* Stock Purchase Form */}
        <section className="card">
          <h3 className="section-title">Record Stock Purchase</h3>

          {purchaseError && <div className="alert-error">{purchaseError}</div>}
          {purchaseSuccess && <div className="alert-success">{purchaseSuccess}</div>}

          <form onSubmit={handleStockPurchase} className="login-form" noValidate>
            <div className="form-group">
              <label htmlFor="purch-product">Product *</label>
              <select
                id="purch-product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                required
              >
                <option value="">Select product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku}) — Current: {p.stock_qty} {p.unit}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="purch-qty">Quantity to Add *</label>
                <input
                  id="purch-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="purch-cost">Unit Purchase Cost (&#8377;, optional)</label>
                <input
                  id="purch-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Keep existing"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="purch-notes">Notes / Supplier Ref</label>
              <input
                id="purch-notes"
                type="text"
                placeholder="e.g. PO-2026-104 from TechDistributors"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Updating Stock...' : 'Add Stock Purchase'}
            </button>
          </form>
        </section>

        {/* Current Stock List */}
        <section className="card table-card">
          <div className="card-header-bar">
            <h3>Current Stock List</h3>
          </div>
          {loading ? (
            <div className="table-empty">Loading stock list...</div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Stock</th>
                    <th>Reorder</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => {
                    const isOut = p.stock_qty === 0;
                    const isLow = p.stock_qty <= p.reorder_level;
                    return (
                      <tr
                        key={p.id}
                        className={isOut ? 'row-danger' : isLow ? 'row-warning' : ''}
                      >
                        <td>
                          <div className="cell-strong">{p.name}</div>
                          <div className="cell-sub">
                            {p.sku} &middot; HSN {p.hsn_code}
                          </div>
                        </td>
                        <td>{p.category_name}</td>
                        <td className="cell-strong">
                          {p.stock_qty} {p.unit}
                        </td>
                        <td>{p.reorder_level}</td>
                        <td>
                          {isOut ? (
                            <span className="badge badge-danger">Out of Stock</span>
                          ) : isLow ? (
                            <span className="badge badge-warning">Low Stock</span>
                          ) : (
                            <span className="badge badge-success">In Stock</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Stock Movement History */}
      <section className="card table-card">
        <div className="card-header-bar">
          <h3>Stock Movement History</h3>
          <select
            className="filter-select"
            value={movementFilter}
            onChange={(e) => setMovementFilter(e.target.value)}
            aria-label="Filter stock movements by type"
          >
            <option value="">All Movement Types</option>
            <option value="PURCHASE">Purchase</option>
            <option value="SALE">Sale</option>
            <option value="RETURN">Return</option>
            <option value="ADJUSTMENT">Adjustment</option>
            <option value="OPENING">Opening</option>
          </select>
        </div>

        {loading ? (
          <div className="table-empty">Loading movement history...</div>
        ) : visibleMovements.length === 0 ? (
          <div className="table-empty">No stock movements found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date &amp; Time</th>
                  <th>Product</th>
                  <th>Reason</th>
                  <th>Qty Change</th>
                  <th>Reference</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {visibleMovements.map((m) => (
                  <tr key={m.id}>
                    <td>{formatDateTime(m.created_at)}</td>
                    <td>
                      <div className="cell-strong">{m.product_name}</div>
                      <div className="cell-sub">{m.sku}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${MOVEMENT_BADGES[m.movement_type] || 'badge-muted'}`}
                      >
                        {m.movement_type}
                      </span>
                    </td>
                    <td className="cell-strong">
                      {m.change_qty > 0 ? `+${m.change_qty}` : m.change_qty} {m.unit}
                    </td>
                    <td>
                      {m.reference_type ? (
                        <span className="mono-chip">
                          {m.reference_type}
                          {m.reference_id ? ` #${m.reference_id}` : ''}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{m.notes || '—'}</td>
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

export default InventoryPage;
