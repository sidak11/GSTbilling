import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/authContextValue';

const PRIMARY_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/invoices', label: 'Invoices', icon: 'invoices' },
  { to: '/customers', label: 'Customers', icon: 'customers' },
  { to: '/products', label: 'Products', icon: 'products' },
];

const MORE_NAV_ITEMS = [
  { to: '/payments', label: 'Payments', icon: 'payments' },
  { to: '/credit-notes', label: 'Credit Notes', icon: 'creditNotes' },
  { to: '/suppliers', label: 'Suppliers', icon: 'suppliers' },
  { to: '/purchases', label: 'Purchases', icon: 'purchases' },
  { to: '/inventory', label: 'Inventory', icon: 'inventory' },
  { to: '/app/staff', label: 'Staff', icon: 'staff', adminOnly: true },
  { to: '/reports', label: 'Reports', icon: 'reports', adminOnly: true },
  { to: '/audit-logs', label: 'Audit Logs', icon: 'audit', adminOnly: true },
  { to: '/business-settings', label: 'Business Settings', icon: 'settings', adminOnly: true },
];

const PAGE_TITLES = [
  { prefix: '/dashboard', title: 'Dashboard' },
  { prefix: '/invoices/new', title: 'New Invoice' },
  { prefix: '/invoices', title: 'Invoices' },
  { prefix: '/customers', title: 'Customers' },
  { prefix: '/categories', title: 'Categories' },
  { prefix: '/products', title: 'Products' },
  { prefix: '/payments', title: 'Payments' },
  { prefix: '/credit-notes', title: 'Credit Notes' },
  { prefix: '/suppliers', title: 'Suppliers' },
  { prefix: '/purchases/new', title: 'New Purchase' },
  { prefix: '/purchases', title: 'Purchases' },
  { prefix: '/inventory', title: 'Inventory' },
  { prefix: '/app/staff-sales', title: 'Staff Sales Log' },
  { prefix: '/app/staff/', title: 'Staff Profile' },
  { prefix: '/app/staff', title: 'Staff Management' },
  { prefix: '/reports', title: 'Reports' },
  { prefix: '/audit-logs', title: 'Audit Logs' },
  { prefix: '/business-settings', title: 'Business Settings' },
];

const NavIcon = ({ name }) => {
  switch (name) {
    case 'dashboard':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case 'invoices':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );
    case 'customers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'products':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      );
    case 'payments':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'creditNotes':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="14" x2="16" y2="14" />
        </svg>
      );
    case 'suppliers':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="1" y="3" width="15" height="13" />
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
          <circle cx="5.5" cy="18.5" r="2.5" />
          <circle cx="18.5" cy="18.5" r="2.5" />
        </svg>
      );
    case 'purchases':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      );
    case 'inventory':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      );
    case 'reports':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      );
    case 'audit':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <polyline points="9 12 11 14 15 10" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case 'staff':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'lock':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      );
    case 'logout':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
    case 'more':
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="5" r="1.5" fill="currentColor" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
          <circle cx="12" cy="19" r="1.5" fill="currentColor" />
        </svg>
      );
  }
};

const Layout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [badgeHidden, setBadgeHidden] = useState(false);
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const navContainerRef = useRef(null);

  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';
  const roleLabel = isAdmin ? 'Admin' : 'Staff';
  const displayName = user?.full_name || user?.username || 'User';

  const visibleMoreItems = MORE_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const isMoreRouteActive =
    visibleMoreItems.some((item) => location.pathname.startsWith(item.to)) ||
    (isAdmin && location.pathname.startsWith('/app/staff-sales'));

  const matchedTitle = PAGE_TITLES.find((entry) => location.pathname.startsWith(entry.prefix));
  const pageTitle = matchedTitle ? matchedTitle.title : 'Dashboard';

  useEffect(() => {
    if (!moreOpen) return undefined;

    const handleClickOutside = (event) => {
      if (navContainerRef.current && !navContainerRef.current.contains(event.target)) {
        setMoreOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMoreOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [moreOpen]);

  const handleLogout = () => {
    setMoreOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const openChangePasswordModal = () => {
    setMoreOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError('');
    setPwdSuccess('');
    setPwdModalOpen(true);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    setPwdSuccess('');

    if (!currentPassword) {
      setPwdError('Current password is required.');
      return;
    }
    if (newPassword.length < 8) {
      setPwdError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New password and confirmation do not match.');
      return;
    }

    setPwdSaving(true);
    try {
      const res = await api.patch('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPwdSuccess(res.data?.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwdError(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="topbar-brand">
            <span className="brand-mark">GST</span>
            <span className="brand-name">GST Billing</span>
          </div>
          <span className="topbar-divider" aria-hidden="true">/</span>
          <h1 className="topbar-title">{pageTitle}</h1>
        </div>
      </header>

      <main className="page-content">
        <Outlet />
      </main>

      {/* Fixed Top-Right User Badge (with slide-out toggle) */}
      <div className={`floating-user-dock ${badgeHidden ? 'floating-user-dock-hidden' : ''}`}>
        <button
          type="button"
          className="floating-user-toggle"
          onClick={() => setBadgeHidden((prev) => !prev)}
          aria-label={badgeHidden ? 'Show user badge' : 'Hide user badge'}
          title={badgeHidden ? 'Show user badge' : 'Hide user badge'}
        >
          {badgeHidden ? '‹' : '›'}
        </button>
        <div className="floating-user-badge" aria-label="Logged in user">
          <div className="floating-user-avatar">{displayName.charAt(0).toUpperCase()}</div>
          <div className="floating-user-meta">
            <div className="floating-user-name">{displayName}</div>
            <div className="floating-user-role">{roleLabel}</div>
          </div>
        </div>
      </div>

      {/* Fixed Bottom Navigation + Slide-up More Panel */}
      <div className="bottom-nav-wrapper" ref={navContainerRef}>
        {moreOpen && (
          <div className="more-menu-panel" role="menu" aria-label="More navigation">
            {visibleMoreItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                role="menuitem"
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  `more-menu-item ${isActive ? 'more-menu-item-active' : ''}`
                }
              >
                <span className="more-menu-icon">
                  <NavIcon name={item.icon} />
                </span>
                <span>{item.label}</span>
              </NavLink>
            ))}

            <div className="more-menu-divider" />

            <button
              type="button"
              role="menuitem"
              className="more-menu-item"
              onClick={openChangePasswordModal}
            >
              <span className="more-menu-icon">
                <NavIcon name="lock" />
              </span>
              <span>Change Password</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="more-menu-item more-menu-logout"
              onClick={handleLogout}
            >
              <span className="more-menu-icon">
                <NavIcon name="logout" />
              </span>
              <span>Logout</span>
            </button>
          </div>
        )}

        <nav className="bottom-nav" aria-label="Primary navigation">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                `bottom-nav-item ${isActive ? 'bottom-nav-item-active' : ''}`
              }
            >
              <span className="bottom-nav-icon">
                <NavIcon name={item.icon} />
              </span>
              <span className="bottom-nav-label">{item.label}</span>
            </NavLink>
          ))}

          <button
            type="button"
            className={`bottom-nav-item bottom-nav-button ${
              moreOpen || isMoreRouteActive ? 'bottom-nav-item-active' : ''
            }`}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            onClick={() => setMoreOpen((prev) => !prev)}
          >
            <span className="bottom-nav-icon">
              <NavIcon name="more" />
            </span>
            <span className="bottom-nav-label">More</span>
          </button>
        </nav>
      </div>

      {pwdModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-password-modal-title"
        >
          <div className="modal-card modal-card-sm">
            <div className="modal-header">
              <h3 id="change-password-modal-title">Change Password</h3>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPwdModalOpen(false)}
                disabled={pwdSaving}
                aria-label="Close modal"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleChangePassword} noValidate>
              <div className="modal-body">
                {pwdError && <div className="alert-error">{pwdError}</div>}
                {pwdSuccess && <div className="alert-success">{pwdSuccess}</div>}

                <div className="form-group">
                  <label htmlFor="cp-current">Current Password *</label>
                  <input
                    id="cp-current"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="cp-new">New Password (min 8 chars) *</label>
                  <input
                    id="cp-new"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="cp-confirm">Confirm New Password *</label>
                  <input
                    id="cp-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPwdModalOpen(false)}
                  disabled={pwdSaving}
                >
                  Close
                </button>
                <button type="submit" className="btn-primary btn-auto" disabled={pwdSaving}>
                  {pwdSaving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Layout;
