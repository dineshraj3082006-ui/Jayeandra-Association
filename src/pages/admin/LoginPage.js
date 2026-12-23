import React, { useState } from 'react';
import { Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { Container, Card, Form, Button, Alert, Spinner } from 'react-bootstrap';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, SUPABASE_CONFIG_ERROR } from '../../supabase';
import {
  FaLock,
  FaEnvelope,
  FaSignInAlt,
  FaEye,
  FaEyeSlash,
  FaUserGraduate,
  FaSignOutAlt,
  FaExclamationTriangle,
} from 'react-icons/fa';

export default function LoginPage() {
  const { login, logout, isAuthenticated, isAdmin, currentUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const promptMessage = location.state?.message || '';
  const isUnauthorized = location.state?.unauthorized || false;
  const configError = isSupabaseConfigured === false ? SUPABASE_CONFIG_ERROR : '';

  // If already logged in as Admin, send directly to Admin Dashboard
  if (isAuthenticated && isAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  async function handleSwitchToAdmin() {
    setLoading(true);
    try {
      await logout();
      setError('');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (configError) {
      setError(configError);
      return;
    }
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setLoading(true);
    try {
      const { data, error: loginError } = await login(email, password);
      if (loginError) throw loginError;
      if (data?.user?.role !== 'admin') {
        await logout();
        throw new Error(
          'This account does not have administrator privileges. Please sign in with admin credentials.'
        );
      }
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      const msg = String(err?.message || '');
      if (/database error querying schema/i.test(msg)) {
        setError(
          'Supabase Auth reported "Database error querying schema". If this admin user was created via SQL, repair NULL token columns on auth.users (confirmation_token, recovery_token, email_change_token_new, email_change) and ensure an auth.identities row exists in Supabase SQL Editor.'
        );
      } else {
        setError(msg || 'Login failed. Please verify your administrator credentials.');
      }
    } finally {
      setLoading(false);
    }
  }

  // If logged in as Alumni Member, prompt to switch accounts first
  if (isAuthenticated && !isAdmin) {
    return (
      <div className="auth-bg d-flex align-items-center justify-content-center min-vh-100 py-4 py-sm-5 px-2">
        <Container style={{ maxWidth: 480 }}>
          <div className="text-center mb-3 mb-sm-4">
            <div
              className="rounded-circle overflow-hidden shadow-sm mx-auto mb-3"
              style={{
                width: 72,
                height: 72,
                border: '2px solid var(--brand-gold)',
                background: '#FFFFFF',
              }}
            >
              <img src="/logo.png" alt="Jayeandra Association Logo" width={72} height={72} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h1 className="academic-title fw-bold mb-1" style={{ fontSize: 'clamp(1.4rem, 4vw, 1.8rem)', color: 'var(--brand-navy)' }}>
              Admin Portal
            </h1>
            <p className="fw-semibold mb-1" style={{ fontSize: '0.92rem', color: 'var(--brand-maroon)' }}>
              Role Switch Required
            </p>
          </div>

          <Card className="surface-card border-0 p-2 p-sm-3">
            <Card.Body className="p-3 p-sm-4 text-center">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3"
                style={{
                  width: 56,
                  height: 56,
                  background: 'var(--brand-gold-soft)',
                  border: '1.5px solid var(--brand-gold)',
                  color: 'var(--brand-navy)',
                }}
              >
                <FaUserGraduate size={24} aria-hidden="true" />
              </div>

              <h5 className="fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>Currently Signed In as Member</h5>
              <p className="text-muted small mb-3">
                You are currently signed in with the alumni member account:
                <br />
                <strong style={{ color: 'var(--brand-maroon)' }}>{currentUser?.email || 'Alumni Member'}</strong>
              </p>

              <Alert variant="warning" className="text-start small py-2 px-3 mb-3 d-flex align-items-start gap-2">
                <FaExclamationTriangle className="flex-shrink-0 mt-1" aria-hidden="true" />
                <span>
                  The Admin Portal is restricted to association managers. To enter, please switch from your Member
                  account to an Administrator account.
                </span>
              </Alert>

              <div className="d-flex flex-column gap-2 mt-4">
                <Button
                  className="btn-heritage-maroon w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2"
                  onClick={handleSwitchToAdmin}
                  disabled={loading}
                >
                  {loading ? <Spinner size="sm" animation="border" /> : <><FaSignOutAlt /> Sign Out &amp; Switch to Admin</>}
                </Button>
                <Button
                  className="btn-academic-outline w-100 py-2 d-flex align-items-center justify-content-center gap-2"
                  onClick={() => navigate('/member/dashboard')}
                >
                  <FaUserGraduate /> Return to Member Dashboard
                </Button>
                <Button
                  variant="link"
                  className="text-muted text-decoration-none small mt-1"
                  onClick={() => navigate('/')}
                >
                  ← Return to Public Home
                </Button>
              </div>
            </Card.Body>
          </Card>
        </Container>
      </div>
    );
  }

  return (
    <div className="auth-bg d-flex align-items-center justify-content-center min-vh-100 py-4 py-sm-5 px-2">
      <Container style={{ maxWidth: 460 }}>
        {/* Centered Brand Header */}
        <div className="text-center mb-3 mb-sm-4">
          <div
            className="rounded-circle overflow-hidden shadow-sm mx-auto mb-3"
            style={{
              width: 76,
              height: 76,
              border: '2px solid var(--brand-gold)',
              background: 'var(--brand-navy)',
            }}
          >
            <img src="/logo.png" alt="Jayeandra Association Crest" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <h2 className="display-heading fw-bold mb-1" style={{ fontSize: 'clamp(1.5rem, 4vw, 1.85rem)', color: 'var(--brand-navy)' }}>
            Admin Portal
          </h2>
          <p className="fw-semibold mb-1" style={{ fontSize: '0.96rem', color: 'var(--brand-maroon)' }}>
            Jayeandra Alumni Association
          </p>
          <p className="text-muted small">Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram</p>
        </div>

        <Card className="surface-card border shadow-sm p-1 p-sm-3">
          <Card.Body className="p-3 p-sm-4">
            {configError && (
              <Alert variant="danger" className="py-2 small d-flex align-items-start gap-2">
                <FaExclamationTriangle className="flex-shrink-0 mt-1" aria-hidden="true" />
                <span>{configError}</span>
              </Alert>
            )}

            {promptMessage && (
              <Alert variant={isUnauthorized ? 'warning' : 'info'} dismissible onClose={() => { }} className="py-2 small">
                {promptMessage}
              </Alert>
            )}

            {error && (
              <Alert variant="danger" dismissible onClose={() => setError('')} className="py-2 small">
                {error}
              </Alert>
            )}

            <Form onSubmit={handleSubmit}>
              <Form.Group className="mb-3" controlId="admin-login-email">
                <Form.Label className="fw-semibold small">Admin Email Address</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaEnvelope style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                  </span>
                  <Form.Control
                    type="email"
                    name="email"
                    autoComplete="email"
                    spellCheck={false}
                    placeholder="admin@association.org"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </Form.Group>

              <Form.Group className="mb-4" controlId="admin-login-password">
                <Form.Label className="fw-semibold small">Password</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaLock style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                  </span>
                  <Form.Control
                    type={showPass ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowPass(!showPass)}
                    style={{ borderColor: 'var(--border-stone-strong)', color: 'var(--brand-navy)', background: 'var(--brand-ivory)', minWidth: 44 }}
                    title={showPass ? 'Hide password' : 'Show password'}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <FaEyeSlash /> : <FaEye />}
                  </button>
                </div>
              </Form.Group>

              <Button
                type="submit"
                className="btn-heritage-maroon w-100 py-3 fw-bold"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Spinner animation="border" size="sm" className="me-2" />
                    Authenticating…
                  </>
                ) : (
                  <>
                    <FaSignInAlt className="me-2" aria-hidden="true" /> Secure Admin Sign In
                  </>
                )}
              </Button>
            </Form>
          </Card.Body>
        </Card>

        <div className="text-center mt-3 mt-sm-4 d-flex justify-content-center gap-3">
          <Link to="/" className="text-muted text-decoration-none small hover-underline">
            ← Return Home
          </Link>
          <span className="text-muted small">|</span>
          <Link to="/member/login" className="text-muted text-decoration-none small hover-underline">
            Member Login
          </Link>
        </div>
      </Container>
    </div>
  );
}
