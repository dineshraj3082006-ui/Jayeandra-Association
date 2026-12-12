import React, { useState } from 'react';
import { Container, Card, Form, Button, Spinner, Alert } from 'react-bootstrap';
import { Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured, SUPABASE_CONFIG_ERROR } from '../../supabase';
import { useAuth } from '../../contexts/AuthContext';
import {
  FaEnvelope, FaLock, FaSignInAlt, FaInfoCircle,
  FaExclamationTriangle, FaEye, FaEyeSlash, FaKey,
  FaShieldAlt, FaSignOutAlt
} from 'react-icons/fa';

export default function MemberLoginPage() {
  const { login, logout, isAuthenticated, isAdmin, currentUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const promptMessage = location.state?.message || '';
  const redirectTarget = location.state?.from || '/member/dashboard';
  const configError = isSupabaseConfigured === false ? SUPABASE_CONFIG_ERROR : '';

  // If already logged in as Member, redirect directly to dashboard
  if (isAuthenticated && !isAdmin) {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleSwitchToMember() {
    setLoading(true);
    try {
      await logout();
      setError('');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (configError) {
      setError(configError);
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Please enter your email address above first, then click "Forgot Password".');
      return;
    }
    setError('');
    setResetMessage('');
    setResetLoading(true);

    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin + '/member/login',
      });
      if (resetErr) throw resetErr;
      setResetMessage(`A password reset link has been sent to ${cleanEmail}. Please check your inbox (and spam/junk folder).`);
    } catch (err) {
      console.error('Password reset error:', err);
      setError(err.message || 'Could not send reset email. Please try again.');
    } finally {
      setResetLoading(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setResetMessage('');
    if (configError) {
      setError(configError);
      return;
    }
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      // 1. Authenticate using centralized AuthContext
      const { data, error: authError } = await login(cleanEmail, password);
      if (authError) throw authError;

      const user = data.user;

      // 2. If user is admin, navigate directly to admin dashboard
      if (user.role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
        return;
      }

      // 3. Link or check member profile in database for alumni members
      const { data: member } = await supabase
        .from('members')
        .select('*')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (!member) {
        // Auto-provision profile if missing
        const memberId = `ALM${Date.now().toString().slice(-4)}`;
        await supabase.from('members').insert([
          {
            user_id: user.id,
            member_id: memberId,
            name: user.user_metadata?.display_name || cleanEmail.split('@')[0],
            email: cleanEmail,
            phone: '',
            batch: '23-24',
            school_group: 'Computer Science',
            is_active: true,
            role: 'member',
          }
        ]);
      } else if (!member.user_id && user.id) {
        // Link user_id safely (via SECURITY DEFINER RPC when deployed, with update fallback)
        try {
          const { error: rpcErr } = await supabase.rpc('link_my_member_profile');
          if (rpcErr) {
            await supabase.from('members').update({ user_id: user.id }).eq('id', member.id);
          }
        } catch {
          await supabase.from('members').update({ user_id: user.id }).eq('id', member.id);
        }
      }

      navigate(redirectTarget, { replace: true });

    } catch (err) {
      console.error('Login error:', err);
      if (err.message?.toLowerCase().includes('invalid login credentials')) {
        setError('Invalid email or password. Please verify your credentials or click "Forgot Password?" below.');
      } else if (err.message?.toLowerCase().includes('email not confirmed')) {
        setError('Email not yet confirmed. You can disable "Confirm email" in Supabase -> Authentication -> Providers -> Email for instant login.');
      } else {
        setError(err.message || 'Authentication failed. Please verify credentials.');
      }
    } finally {
      setLoading(false);
    }
  }

  // If currently signed in as Administrator, prompt to confirm switching roles
  if (isAuthenticated && isAdmin) {
    return (
      <div className="auth-bg d-flex align-items-center justify-content-center min-vh-100 py-4 py-sm-5 px-2">
        <Container style={{ maxWidth: 480 }}>
          <div className="text-center mb-3 mb-sm-4">
            <div
              className="rounded-circle overflow-hidden shadow-lg mx-auto mb-3"
              style={{
                width: 76, height: 76,
                border: '2px solid rgba(197, 155, 39, 0.75)',
                background: '#07090e'
              }}
            >
              <img src="/logo.png" alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </div>
            <h2 className="academic-title text-white mb-1" style={{ fontSize: 'clamp(1.4rem, 4vw, 1.8rem)' }}>Member Login</h2>
            <p style={{ color: '#dfb74c', fontSize: '0.82rem', fontWeight: 500 }}>
              Jayeandra Association • Sri Jayeandra Saraswathy Vidyaalayaa
            </p>
          </div>

          <Card className="dark-card border-0 shadow-lg p-2 p-sm-3" style={{ border: '1px solid rgba(197, 155, 39, 0.4)' }}>
            <Card.Body className="p-3 p-sm-4 text-center">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-3"
                style={{ width: 56, height: 56, background: 'rgba(245, 158, 11, 0.15)', border: '1.5px solid #f59e0b', color: '#f59e0b' }}
              >
                <FaShieldAlt size={26} />
              </div>

              <h5 className="text-white fw-bold mb-2">Currently Signed In as Administrator</h5>
              <p className="text-muted small mb-3">
                You are active in an administrator session:
                <br />
                <strong className="text-warning">{currentUser?.email || 'Administrator'}</strong>
              </p>

              <Alert variant="info" className="text-start small py-2 px-3 mb-3 d-flex align-items-start gap-2" style={{ background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8' }}>
                <FaInfoCircle className="flex-shrink-0 mt-1" />
                <span>To log in as a personal alumni member, you need to sign out of the Administrator account first.</span>
              </Alert>

              <div className="d-flex flex-column gap-2 mt-4">
                <Button
                  className="btn-academic-gold w-100 py-2 fw-bold d-flex align-items-center justify-content-center gap-2"
                  onClick={handleSwitchToMember}
                  disabled={loading}
                >
                  {loading ? <Spinner size="sm" animation="border" /> : <><FaSignOutAlt /> Sign Out &amp; Switch to Member Login</>}
                </Button>
                <Button
                  variant="outline-warning"
                  className="w-100 py-2 d-flex align-items-center justify-content-center gap-2"
                  onClick={() => navigate('/admin/dashboard')}
                >
                  <FaShieldAlt /> Return to Admin Dashboard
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
        {/* Brand Header */}
        <div className="text-center mb-3 mb-sm-4">
          <div
            className="rounded-circle overflow-hidden shadow-lg mx-auto mb-3"
            style={{
              width: 76, height: 76,
              border: '2px solid rgba(197, 155, 39, 0.75)',
              background: '#07090e'
            }}
          >
            <img src="/logo.png" alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <h2 className="academic-title text-white mb-1" style={{ fontSize: 'clamp(1.5rem, 4vw, 1.8rem)' }}>Member Login</h2>
          <p style={{ color: '#dfb74c', fontSize: '0.82rem', fontWeight: 500 }}>
            Jayeandra Association • Sri Jayeandra Saraswathy Vidyaalayaa
          </p>
        </div>

        <Card className="dark-card border-0 shadow-lg p-1 p-sm-3">
          <Card.Body className="p-3 p-sm-4">
            {configError && (
              <Alert variant="danger" className="rounded-3 p-3 small d-flex align-items-start gap-2 mb-3">
                <FaExclamationTriangle className="flex-shrink-0 mt-1" />
                <span>{configError}</span>
              </Alert>
            )}

            {promptMessage && (
              <div className="rounded-3 py-2 px-3 small d-flex align-items-center gap-2 mb-3" style={{ background: 'rgba(223, 183, 76, 0.15)', color: '#dfb74c', border: '1px solid rgba(223, 183, 76, 0.3)' }}>
                <FaInfoCircle className="flex-shrink-0" size={16} />
                <span>{promptMessage}</span>
              </div>
            )}

            {resetMessage && (
              <Alert variant="success" className="rounded-3 p-3 small d-flex flex-column gap-2 mb-3 shadow" style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', color: '#d1fae5' }}>
                <div className="d-flex align-items-center gap-2 fw-bold text-white">
                  <FaKey size={16} style={{ color: '#10b981' }} />
                  <span>Password Reset Dispatched</span>
                </div>
                <div>{resetMessage}</div>
              </Alert>
            )}

            <Form onSubmit={handleSubmit}>
              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small text-white">Registered Email Address</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaEnvelope style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </div>
              </Form.Group>

              <Form.Group className="mb-2">
                <div className="d-flex justify-content-between align-items-center mb-1 flex-wrap gap-1">
                  <Form.Label className="fw-semibold small text-white mb-0">Password</Form.Label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={resetLoading}
                    className="btn btn-link p-0 text-decoration-none"
                    style={{ color: '#dfb74c', fontSize: '0.8rem' }}
                  >
                    {resetLoading ? 'Sending link...' : 'Forgot Password?'}
                  </button>
                </div>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaLock style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ borderColor: 'var(--border-navy)', color: '#94a3b8', background: 'var(--bg-input)', minWidth: 44 }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <FaEyeSlash /> : <FaEye />}
                  </button>
                </div>
              </Form.Group>

              {error && (
                <div
                  className="rounded-3 p-3 my-3 d-flex flex-column gap-2"
                  style={{
                    background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.16), rgba(7, 9, 14, 0.95))',
                    border: '1.5px solid #ef4444'
                  }}
                >
                  <div className="d-flex align-items-start gap-2">
                    <FaExclamationTriangle size={18} style={{ color: '#ef4444', flexShrink: 0, marginTop: 2 }} />
                    <div className="small text-white">{error}</div>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="btn-academic-gold w-100 py-3 mt-3 d-flex align-items-center justify-content-center gap-2"
                disabled={loading}
              >
                {loading
                  ? <><Spinner size="sm" className="me-2" />Verifying credentials...</>
                  : <><FaSignInAlt /> Access Member Portal</>
                }
              </Button>
            </Form>

            <hr className="my-3 my-sm-4" style={{ borderColor: 'rgba(255,255,255,0.08)' }} />

            <div className="text-center">
              <p className="small mb-2" style={{ color: '#94a3b8' }}>Don't have an association account?</p>
              <Link to="/member/register" className="btn-academic-outline py-2 px-4 d-inline-block text-decoration-none" style={{ fontSize: '0.85rem' }}>
                Register as Member
              </Link>
            </div>
          </Card.Body>
        </Card>

        {/* Links */}
        <div className="text-center mt-3 mt-sm-4 d-flex justify-content-center gap-3">
          <Link to="/" className="text-muted small text-decoration-none hover-underline">← Return Home</Link>
          <span className="text-muted small">|</span>
          <Link to="/admin/login" className="text-muted small text-decoration-none hover-underline">Admin Portal</Link>
        </div>
      </Container>
    </div>
  );
}
