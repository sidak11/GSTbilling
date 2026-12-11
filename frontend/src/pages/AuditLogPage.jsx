import { Fragment, useCallback, useEffect, useState } from 'react';
import api from '../api/axios';

const AUDIT_TABLES = [
  'products',
  'customers',
  'invoices',
  'payments',
  'credit_notes',
  'users',
  'business_settings',
];

const ACTION_BADGE_MAP = {
  INSERT: 'badge-success',
  UPDATE: 'badge-warning',
  DELETE: 'badge-danger',
};

const formatTimestamp = (value) => {
  if (!value) return '—';
  return String(value).replace('T', ' ').slice(0, 19);
};

const computeChangedFields = (oldObj, newObj) => {
  const keys = Array.from(
    new Set([
      ...Object.keys(oldObj && typeof oldObj === 'object' ? oldObj : {}),
      ...Object.keys(newObj && typeof newObj === 'object' ? newObj : {}),
    ]),
  );

  return keys.map((key) => {
    const oldVal = oldObj ? oldObj[key] : undefined;
    const newVal = newObj ? newObj[key] : undefined;
    const changed = JSON.stringify(oldVal) !== JSON.stringify(newVal);
    return { key, oldVal, newVal, changed };
  });
};

const AuditLogPage = () => {
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });

  const [tableName, setTableName] = useState('');
  const [action, setAction] = useState('');
  const [recordId, setRecordId] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const params = { page, limit: 20 };
      if (tableName) params.table_name = tableName;
      if (action) params.action = action;
      if (recordId.trim()) params.record_id = recordId.trim();
      if (userFilter.trim()) params.user = userFilter.trim();
      if (fromDate) params.from_date = fromDate;
      if (toDate) params.to_date = toDate;

      const res = await api.get('/audit-logs', { params });
      setLogs(res.data?.data?.audit_logs || []);
      setPagination(
        res.data?.data?.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 },
      );
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, tableName, action, recordId, userFilter, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLogs();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchLogs]);

  const clearFilters = () => {
    setTableName('');
    setAction('');
    setRecordId('');
    setUserFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  return (
    <div className="page-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <select
            className="filter-select"
            value={tableName}
            onChange={(e) => {
              setTableName(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by table name"
          >
            <option value="">All Tables</option>
            {AUDIT_TABLES.map((tbl) => (
              <option key={tbl} value={tbl}>
                {tbl}
              </option>
            ))}
          </select>

          <select
            className="filter-select"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by action"
          >
            <option value="">All Actions</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>

          <input
            type="number"
            min="1"
            step="1"
            className="filter-select"
            style={{ width: 120 }}
            placeholder="Record ID"
            value={recordId}
            onChange={(e) => {
              setRecordId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by record ID"
          />

          <input
            type="search"
            className="search-input"
            placeholder="Filter by user..."
            value={userFilter}
            onChange={(e) => {
              setUserFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by user"
          />

          <input
            type="date"
            className="filter-select"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            title="From date"
          />

          <input
            type="date"
            className="filter-select"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            title="To date"
          />

          {(tableName || action || recordId || userFilter || fromDate || toDate) && (
            <button type="button" className="btn-secondary" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
      </div>

      {pageError && <div className="alert-error">{pageError}</div>}

      <div className="card table-card">
        {loading ? (
          <div className="table-empty">Loading audit logs...</div>
        ) : logs.length === 0 ? (
          <div className="table-empty">No matching audit log entries found.</div>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>User</th>
                  <th>Table</th>
                  <th>Record ID</th>
                  <th>Action</th>
                  <th>Changes</th>
                  <th className="text-right">Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => {
                  const isExpanded = expandedId === row.id;
                  const fieldDiffs = computeChangedFields(row.old_values, row.new_values);
                  const changedKeys = fieldDiffs.filter((f) => f.changed).map((f) => f.key);

                  return (
                    <Fragment key={row.id}>
                      <tr>
                        <td>{formatTimestamp(row.changed_at)}</td>
                        <td>
                          {row.changed_by_name ? (
                            <>
                              <div className="cell-strong">{row.changed_by_name}</div>
                              <div className="cell-sub">@{row.changed_by_username}</div>
                            </>
                          ) : (
                            <span className="badge badge-muted">System / Seed</span>
                          )}
                        </td>
                        <td>
                          <span className="mono-chip">{row.table_name}</span>
                        </td>
                        <td>#{row.record_id}</td>
                        <td>
                          <span className={`badge ${ACTION_BADGE_MAP[row.action] || 'badge-muted'}`}>
                            {row.action}
                          </span>
                        </td>
                        <td>
                          {row.action === 'UPDATE' ? (
                            changedKeys.length > 0 ? (
                              <span className="cell-sub">{changedKeys.join(', ')}</span>
                            ) : (
                              <span className="cell-sub">Metadata / non-audited field</span>
                            )
                          ) : (
                            <span className="cell-sub">{fieldDiffs.length} field(s)</span>
                          )}
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            onClick={() => setExpandedId(isExpanded ? null : row.id)}
                          >
                            {isExpanded ? 'Hide Diff' : 'View Diff'}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr>
                          <td colSpan={7} style={{ background: '#f8fafc', padding: 16 }}>
                            <div className="page-stack" style={{ gap: 12 }}>
                              <div className="table-responsive">
                                <table className="data-table">
                                  <thead>
                                    <tr>
                                      <th>Field</th>
                                      <th>Old Value</th>
                                      <th>New Value</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {fieldDiffs.map((f) => (
                                      <tr
                                        key={f.key}
                                        style={
                                          f.changed && row.action === 'UPDATE'
                                            ? { background: '#fef9c3' }
                                            : undefined
                                        }
                                      >
                                        <td className="cell-strong">{f.key}</td>
                                        <td>
                                          {f.oldVal === undefined
                                            ? '—'
                                            : JSON.stringify(f.oldVal)}
                                        </td>
                                        <td>
                                          {f.newVal === undefined
                                            ? '—'
                                            : JSON.stringify(f.newVal)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>

                              <div className="detail-parties">
                                <div>
                                  <div className="card-label">Old JSON</div>
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: 10,
                                      background: '#fff',
                                      border: '1px solid #e2e8f0',
                                      borderRadius: 6,
                                      fontSize: 12,
                                      overflowX: 'auto',
                                    }}
                                  >
                                    {row.old_values ? JSON.stringify(row.old_values, null, 2) : 'null'}
                                  </pre>
                                </div>
                                <div>
                                  <div className="card-label">New JSON</div>
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: 10,
                                      background: '#fff',
                                      border: '1px solid #e2e8f0',
                                      borderRadius: 6,
                                      fontSize: 12,
                                      overflowX: 'auto',
                                    }}
                                  >
                                    {row.new_values ? JSON.stringify(row.new_values, null, 2) : 'null'}
                                  </pre>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
    </div>
  );
};

export default AuditLogPage;
