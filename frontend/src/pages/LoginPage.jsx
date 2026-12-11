import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextValue';

const ROLE_OPTIONS = [
  {
    value: 'admin',
    label: 'Admin',
    description: 'Full access to billing, deletions & GST reports',
    tone: 'primary',
  },
  {
    value: 'cashier',
    label: 'Staff',
    description: 'Create invoices, record payments & manage stock',
    tone: 'success',
  },
];

const RoleIcon = ({ role }) => {
  if (role === 'admin') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
};

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const LoginPage = () => {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedRole, setSelectedRole] = useState(null);
  const [pressingRole, setPressingRole] = useState(null);
  const [ripple, setRipple] = useState(null);
  const rippleTimeoutRef = useRef(null);
  const pressTimeoutRef = useRef(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = location.state?.from?.pathname || '/dashboard';

  useEffect(() => {
    if (isAuthenticated) {
      navigate(redirectTo, { replace: true });
    }
  }, [isAuthenticated, navigate, redirectTo]);

  useEffect(() => {
    return () => {
      if (rippleTimeoutRef.current) clearTimeout(rippleTimeoutRef.current);
      if (pressTimeoutRef.current) clearTimeout(pressTimeoutRef.current);
    };
  }, []);

  const handleSelectRole = (roleValue, event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const hasCoords = event.clientX !== 0 || event.clientY !== 0;
    const x = hasCoords ? event.clientX - rect.left : rect.width / 2;
    const y = hasCoords ? event.clientY - rect.top : rect.height / 2;
    const size = Math.max(rect.width, rect.height) * 2;

    if (pressTimeoutRef.current) clearTimeout(pressTimeoutRef.current);
    if (rippleTimeoutRef.current) clearTimeout(rippleTimeoutRef.current);

    setPressingRole(roleValue);
    pressTimeoutRef.current = setTimeout(() => {
      setPressingRole(null);
    }, 130);

    setRipple({ role: roleValue, x, y, size, key: Date.now() });
    rippleTimeoutRef.current = setTimeout(() => {
      setRipple(null);
    }, 480);

    setSelectedRole(roleValue);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!selectedRole) {
      setError('Please select a role (Admin or Staff) to continue.');
      return;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedUsername, password, selectedRole);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const apiMessage =
        err.response?.data?.message ||
        'Unable to sign in. Please verify your credentials and server connection.';
      setError(apiMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card login-card-wide">
        <div className="login-header">
          <div className="login-badge">GST</div>
          <h1>GST Billing &amp; Inventory</h1>
          <p>Select your role and sign in to continue.</p>
        </div>

        <div className="role-cards-grid" role="radiogroup" aria-label="Select account role">
          {ROLE_OPTIONS.map((option) => {
            const isSelected = selectedRole === option.value;
            const isPressing = pressingRole === option.value;

            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={(e) => handleSelectRole(option.value, e)}
                disabled={submitting}
                className={[
                  'role-card',
                  `role-card-${option.tone}`,
                  isSelected ? 'role-card-selected' : '',
                  isPressing ? 'role-card-pressing' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {ripple && ripple.role === option.value && (
                  <span
                    key={ripple.key}
                    className="role-ripple"
                    style={{
                      width: ripple.size,
                      height: ripple.size,
                      left: ripple.x - ripple.size / 2,
                      top: ripple.y - ripple.size / 2,
                    }}
                  />
                )}

                <div className="role-card-top">
                  <span className="role-card-icon">
                    <RoleIcon role={option.value} />
                  </span>
                  <span className="role-card-check" aria-hidden="true">
                    {isSelected && <CheckIcon />}
                  </span>
                </div>

                <div className="role-card-title">{option.label}</div>
                <div className="role-card-desc">{option.description}</div>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder={selectedRole === 'admin' ? 'e.g. admin' : 'e.g. priya'}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary"
            disabled={!selectedRole || submitting}
          >
            {submitting && <span className="btn-spinner" aria-hidden="true" />}
            <span>{submitting ? 'Signing in...' : 'Login'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
