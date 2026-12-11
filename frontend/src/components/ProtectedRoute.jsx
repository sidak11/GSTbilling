import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/authContextValue';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-loading-screen">
        <div className="spinner" aria-label="Checking session" />
        <p>Verifying session...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const userRole = String(user?.role || '').toLowerCase();
    const permitted = allowedRoles.map((r) => r.toLowerCase()).includes(userRole);
    if (!permitted) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  return children;
};

export default ProtectedRoute;
