import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';
import { ALLOWED_GST_RATES, validateProductForm } from '../utils/validators';

const EMPTY_PRODUCT = {
  category_id: '',
  sku: '',
  name: '',
  description: '',
  hsn_code: '',
  unit: 'PCS',
  purchase_price: '0',
  selling_price: '',
  gst_rate: '18',
  stock_qty: '0',
  reorder_level: '10',
  is_active: true,
};

const ProductsPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [togglingId, setTogglingId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get('/categories')
      .then((res) => {
        if (active) setCategories(res.data?.data?.categories || []);
      })
      .catch(() => {
        // Handled when opening product modal if empty
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page, limit: 20 };
      if (search.trim()) params.search = search.trim();
      if (categoryFilter) params.category_id = categoryFilter;
      if (lowStockOnly) params.low_stock = 'true';

      const res = await api.get('/products', { params });
      setProducts(res.data?.data?.products || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, lowStockOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProducts();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchProducts]);

  const openAddModal = () => {
    setEditingProduct(null);
    setForm({
      ...EMPTY_PRODUCT,
      category_id: categories[0]?.id ? String(categories[0].id) : '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (product) => {
    setEditingProduct(product);
    setForm({
      category_id: String(product.category_id),
      sku: product.sku || '',
      name: product.name || '',
      description: product.description || '',
      hsn_code: product.hsn_code || '',
      unit: product.unit || 'PCS',
      purchase_price: String(product.purchase_price ?? '0'),
      selling_price: String(product.selling_price ?? ''),
      gst_rate: String(Number(product.gst_rate)),
      stock_qty: String(product.stock_qty ?? '0'),
      reorder_level: String(product.reorder_level ?? '10'),
      is_active: Boolean(product.is_active),
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleFieldChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : name === 'sku' ? value.toUpperCase() : value,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const clientError = validateProductForm(form);
    if (clientError) {
      setFormError(clientError);
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const payload = {
        category_id: Number(form.category_id),
        sku: form.sku.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim() || null,
        hsn_code: form.hsn_code.trim(),
        unit: form.unit.trim().toUpperCase(),
        purchase_price: form.purchase_price === '' ? 0 : Number(form.purchase_price),
        selling_price: Number(form.selling_price),
        gst_rate: Number(form.gst_rate),
        stock_qty: Number(form.stock_qty),
        reorder_level: form.reorder_level === '' ? 10 : Number(form.reorder_level),
        is_active: form.is_active ? 1 : 0,
      };

      if (editingProduct) {
        await api.put(`/products/${editingProduct.id}`, payload);
      } else {
        await api.post('/products', payload);
      }
      setModalOpen(false);
      await fetchProducts();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (product) => {
    setPageError('');
    setTogglingId(product.id);
    try {
      await api.put(`/products/${product.id}`, {
        category_id: Number(product.category_id),
        sku: product.sku,
        name: product.name,
        description: product.description || null,
        hsn_code: product.hsn_code,
        unit: product.unit,
        purchase_price: Number(product.purchase_price),
        selling_price: Number(product.selling_price),
        gst_rate: Number(product.gst_rate),
        stock_qty: Number(product.stock_qty),
        reorder_level: Number(product.reorder_level),
        is_active: product.is_active ? 0 : 1,
      });
      await fetchProducts();
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to update product status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/products/${deleteTarget.id}`);
      setDeleteTarget(null);
      await fetchProducts();
    } catch (err) {
      setDeleteError(
        err.response?.data?.message || 'Unable to delete this product.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <input
            type="search"
            className="search-input"
            placeholder="Search by product name or HSN code..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            aria-label="Search products by name or HSN code"
          />

          <select
            className="filter-select"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <label className="checkbox-filter">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => {
                setLowStockOnly(e.target.checked);
                setPage(1);
              }}
            />
            Low Stock Only
          </label>
        </div>

        <div className="toolbar-actions">
          <Link to="/categories" className="btn-secondary">
            Manage Categories
          </Link>
          <button type="button" className="btn-primary btn-auto" onClick={openAddModal}>
            + Add Product
          </button>
        </div>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading products...</div>
        ) : products.length === 0 ? (
          <div className="table-empty">No matching products found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>HSN Code</th>
                  <th>Selling Price</th>
                  <th>GST %</th>
                  <th>Stock</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const isOutOfStock = product.stock_qty === 0;
                  const isLowStock = product.stock_qty <= product.reorder_level;

                  return (
                    <tr
                      key={product.id}
                      className={
                        isOutOfStock
                          ? 'row-danger'
                          : isLowStock
                            ? 'row-warning'
                            : ''
                      }
                    >
                      <td>
                        <div className="cell-strong">{product.name}</div>
                        <div className="cell-sub">
                          SKU: {product.sku} &middot; Unit: {product.unit}
                        </div>
                      </td>
                      <td>{product.category_name}</td>
                      <td>
                        <span className="mono-chip">{product.hsn_code}</span>
                      </td>
                      <td>
                        <div>&#8377;{Number(product.selling_price).toFixed(2)}</div>
                        <div className="cell-sub">
                          Cost: &#8377;{Number(product.purchase_price).toFixed(2)}
                        </div>
                      </td>
                      <td>{Number(product.gst_rate)}%</td>
                      <td>
                        <div className="cell-strong">
                          {product.stock_qty} {product.unit}
                        </div>
                        <div className="cell-sub">Reorder &le; {product.reorder_level}</div>
                      </td>
                      <td>
                        {!product.is_active ? (
                          <span className="badge badge-muted">Inactive</span>
                        ) : isOutOfStock ? (
                          <span className="badge badge-danger">Out of Stock</span>
                        ) : isLowStock ? (
                          <span className="badge badge-warning">Low Stock</span>
                        ) : (
                          <span className="badge badge-success">In Stock</span>
                        )}
                      </td>
                      <td className="text-right">
                        <div className="action-group">
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            onClick={() => openEditModal(product)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            disabled={togglingId === product.id}
                            onClick={() => handleToggleActive(product)}
                          >
                            {togglingId === product.id
                              ? 'Saving...'
                              : product.is_active
                                ? 'Deactivate'
                                : 'Activate'}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn-sm btn-danger-outline"
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTarget(product);
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <h3 id="product-modal-title">
                {editingProduct ? 'Edit Product' : 'Add Product'}
              </h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setModalOpen(false)}
                disabled={saving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSave} noValidate>
              <div className="modal-body">
                {formError && <div className="alert-error">{formError}</div>}

                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="prod-name">Product Name *</label>
                    <input
                      id="prod-name"
                      name="name"
                      value={form.name}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-category">Category *</label>
                    <select
                      id="prod-category"
                      name="category_id"
                      value={form.category_id}
                      onChange={handleFieldChange}
                      required
                    >
                      <option value="">Select category</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-sku">SKU *</label>
                    <input
                      id="prod-sku"
                      name="sku"
                      placeholder="ITH-MON-24"
                      value={form.sku}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-hsn">HSN Code *</label>
                    <input
                      id="prod-hsn"
                      name="hsn_code"
                      maxLength={8}
                      placeholder="85285200"
                      value={form.hsn_code}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-unit">Unit *</label>
                    <input
                      id="prod-unit"
                      name="unit"
                      placeholder="PCS"
                      value={form.unit}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-gst">GST Rate (%) *</label>
                    <select
                      id="prod-gst"
                      name="gst_rate"
                      value={form.gst_rate}
                      onChange={handleFieldChange}
                      required
                    >
                      {ALLOWED_GST_RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}%
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-purchase">Purchase Price (&#8377;)</label>
                    <input
                      id="prod-purchase"
                      name="purchase_price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.purchase_price}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-selling">Selling Price (&#8377;) *</label>
                    <input
                      id="prod-selling"
                      name="selling_price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.selling_price}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-stock">Stock Quantity *</label>
                    <input
                      id="prod-stock"
                      name="stock_qty"
                      type="number"
                      min="0"
                      step="1"
                      value={form.stock_qty}
                      onChange={handleFieldChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="prod-reorder">Reorder Level</label>
                    <input
                      id="prod-reorder"
                      name="reorder_level"
                      type="number"
                      min="0"
                      step="1"
                      value={form.reorder_level}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group form-group-full">
                    <label htmlFor="prod-desc">Description</label>
                    <input
                      id="prod-desc"
                      name="description"
                      value={form.description}
                      onChange={handleFieldChange}
                    />
                  </div>
                  <div className="form-group form-group-full">
                    <label className="checkbox-filter" htmlFor="prod-active">
                      <input
                        id="prod-active"
                        name="is_active"
                        type="checkbox"
                        checked={Boolean(form.is_active)}
                        onChange={handleFieldChange}
                      />
                      Active product (available for billing)
                    </label>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={saving}>
                  {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}" (${deleteTarget.sku})?`
            : ''
        }
        error={deleteError}
        deleting={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteError('');
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

export default ProductsPage;
