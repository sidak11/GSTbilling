import { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import { useAuth } from '../context/authContextValue';
import { validateCategoryForm } from '../utils/validators';

const EMPTY_CATEGORY = {
  name: '',
  description: '',
};

const CategoriesPage = () => {
  const { user } = useAuth();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [form, setForm] = useState(EMPTY_CATEGORY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const res = await api.get('/categories');
      setCategories(res.data?.data?.categories || []);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/categories')
      .then((res) => {
        if (active) setCategories(res.data?.data?.categories || []);
      })
      .catch((err) => {
        if (active) setPageError(err.response?.data?.message || 'Failed to load categories.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openAddModal = () => {
    setEditingCategory(null);
    setForm(EMPTY_CATEGORY);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (category) => {
    setEditingCategory(category);
    setForm({
      name: category.name || '',
      description: category.description || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const clientError = validateCategoryForm(form);
    if (clientError) {
      setFormError(clientError);
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      if (editingCategory) {
        await api.put(`/categories/${editingCategory.id}`, form);
      } else {
        await api.post('/categories', form);
      }
      setModalOpen(false);
      await fetchCategories();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/categories/${deleteTarget.id}`);
      setDeleteTarget(null);
      await fetchCategories();
    } catch (err) {
      setDeleteError(
        err.response?.data?.message || 'Unable to delete this category.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="muted-text">
          Organize products into categories for inventory tracking and GST sales reports.
        </div>
        <button type="button" className="btn-primary btn-auto" onClick={openAddModal}>
          + Add Category
        </button>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading categories...</div>
        ) : categories.length === 0 ? (
          <div className="table-empty">No categories found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Description</th>
                  <th>Products</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td className="cell-strong">{cat.name}</td>
                    <td>{cat.description || <span className="cell-sub">—</span>}</td>
                    <td>
                      <span className="badge badge-neutral">{cat.product_count ?? 0}</span>
                    </td>
                    <td className="text-right">
                      <div className="action-group">
                        <button
                          type="button"
                          className="btn-sm btn-secondary"
                          onClick={() => openEditModal(cat)}
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn-sm btn-danger-outline"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(cat);
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="category-modal-title">
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="category-modal-title">
                {editingCategory ? 'Edit Category' : 'Add Category'}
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

                <div className="login-form">
                  <div className="form-group">
                    <label htmlFor="cat-name">Category Name *</label>
                    <input
                      id="cat-name"
                      name="name"
                      value={form.name}
                      onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="cat-desc">Description</label>
                    <input
                      id="cat-desc"
                      name="description"
                      value={form.description}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, description: e.target.value }))
                      }
                    />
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
                  {saving ? 'Saving...' : editingCategory ? 'Update Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete Category"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"?`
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

export default CategoriesPage;
