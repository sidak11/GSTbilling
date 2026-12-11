import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextValue';

const PRIMARY_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/invoices', label: 'Invoices', icon: 'invoices' },
  { to: '/customers', label: 'Customers', icon: 'customers' },
  { to: '/products', label: 'Products', icon: 'products' },
];

const MORE_NAV_ITEMS = [
  { to: '/payments', label: 'Payments', icon: 'payments' },
  { to: '/inventory', label: 'Inventory', icon: 'inventory' },
  { to: '/app/staff', label: 'Staff', icon: 'staff', adminOnly: true },
  { to: '/reports', label: 'Reports', icon: 'reports', adminOnly: true },
];

const PAGE_TITLES = [
  { prefix: '/dashboard', title: 'Dashboard' },
  { prefix: '/invoices/new', title: 'New Invoice' },
  { prefix: '/invoices', title: 'Invoices' },
  { prefix: '/customers', title: 'Customers' },
  { prefix: '/categories', title: 'Categories' },
  { prefix: '/products', title: 'Products' },
  { prefix: '/payments', title: 'Payments' },
  { prefix: '/inventory', title: 'Inventory' },
  { prefix: '/app/staff-sales', title: 'Staff Sales Log' },
  { prefix: '/app/staff/', title: 'Staff Profile' },
  { prefix: '/app/staff', title: 'Staff Management' },
  { prefix: '/reports', title: 'Reports' },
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
    case 'staff':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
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
    </div>
  );
};

export default Layout;
