const ConfirmDeleteModal = ({
  open,
  title,
  message,
  error,
  deleting,
  confirmLabel = 'Delete',
  pendingLabel = 'Deleting...',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-modal-title">
      <div className="modal-card modal-card-sm">
        <div className="modal-header">
          <h3 id="delete-modal-title">{title || 'Confirm Delete'}</h3>
          <button
            type="button"
            className="modal-close"
            onClick={onCancel}
            disabled={deleting}
            aria-label="Close modal"
          >
            &times;
          </button>
        </div>

        <div className="modal-body">
          <p className="muted-text">{message}</p>
          {error && (
            <div className="alert-error" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>
              {error}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={deleting}>
            {cancelLabel}
          </button>
          <button type="button" className="btn-danger" onClick={onConfirm} disabled={deleting}>
            {deleting ? pendingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDeleteModal;
