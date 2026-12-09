import React, { useState, useRef } from 'react';
import { Container, Card, Form, Button, Spinner, Row, Col } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../supabase';
import { generateMemberId } from '../../services/memberService';
import {
  FaUser, FaEnvelope, FaLock, FaPhone, FaCalendarAlt,
  FaUserPlus, FaCamera, FaTrash, FaGraduationCap, FaLayerGroup,
  FaExclamationTriangle, FaEye, FaEyeSlash
} from 'react-icons/fa';

const BATCH_OPTIONS = (() => {
  const currentYear = new Date().getFullYear();
  const list = [];
  for (let y = currentYear + 1; y >= 1980; y--) {
    const prevY = y - 1;
    const shortPrev = String(prevY).slice(-2);
    const shortY = String(y).slice(-2);
    list.push(`${shortPrev}-${shortY}`);
  }
  return list;
})();

const SCHOOL_GROUPS = [
  'Computer Science',
  'Commerce',
  'Bio Maths',
  'Pure Science'
];

export default function MemberRegisterPage() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    batch: '23-24',
    customBatch: '',
    group: 'Computer Science',
    joiningDate: new Date().toISOString().split('T')[0],
    notes: ''
  });

  const [photoURL, setPhotoURL]                 = useState('');
  const [photoError, setPhotoError]             = useState('');
  const [showPassword, setShowPassword]         = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError]                       = useState('');
  const [resetSent, setResetSent]               = useState(false);
  const [success, setSuccess]                   = useState('');
  const [registeredMemberId, setRegisteredMemberId] = useState('');
  const [loading, setLoading]                   = useState(false);
  const fileInputRef                            = useRef(null);
  const errorRef                                = useRef(null);
  const navigate                                = useNavigate();

  async function handleSendResetEmail() {
    if (!form.email.trim()) return;
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        form.email.trim().toLowerCase(),
        { redirectTo: window.location.origin + '/member/login' }
      );
      if (resetErr) throw resetErr;
      setResetSent(true);
    } catch (e) {
      console.error(e);
      setError(e.message || 'Could not send reset email.');
    }
  }

  function handleChange(e) {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  }

  function handlePhotoSelect(e) {
    setPhotoError('');
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a valid image file (JPG, PNG, WEBP).');
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setPhotoError('Image size should be under 8MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const MAX_DIM = 240;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        setPhotoURL(dataUrl);
      };
      img.onerror = () => setPhotoError('Could not process selected image.');
      img.src = event.target.result;
    };
    reader.onerror = () => setPhotoError('Failed to read photo file.');
    reader.readAsDataURL(file);
  }

  function handleRemovePhoto() {
    setPhotoURL('');
    setPhotoError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!form.name.trim()) {
      setError('Full name is required.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    if (form.phone && !/^\d{10}$/.test(form.phone.replace(/\s/g, ''))) {
      setError('Please enter a valid 10-digit mobile number.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }

    const finalBatch = form.batch === 'other' ? (form.customBatch.trim() || 'Alumni') : form.batch;
    const cleanEmail = form.email.trim().toLowerCase();
    setLoading(true);

    try {
      // 1. Sign up user with Supabase Auth
      let authUser = null;
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: form.password,
        options: {
          data: {
            display_name: form.name.trim(),
          }
        }
      });

      if (signUpError) {
        // If already registered, attempt login with the provided password
        const isExistingUser =
          signUpError.message?.toLowerCase().includes('already registered') ||
          signUpError.message?.toLowerCase().includes('already exists') ||
          signUpError.code === 'user_already_exists' ||
          signUpError.status === 422;

        if (isExistingUser) {
          const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: form.password,
          });

          if (loginError) {
            throw new Error(`This email is already registered with a different password. Please sign in or reset your password.`);
          }
          authUser = loginData.user;
        } else {
          throw signUpError;
        }
      } else {
        authUser = signUpData.user;
      }

      // 2. Generate clean Member ID
      const memberId = await generateMemberId();

      // 3. Upsert member record into Supabase "members" table
      const memberPayload = {
        user_id: authUser ? authUser.id : null,
        member_id: memberId,
        name: form.name.trim(),
        email: cleanEmail,
        phone: form.phone.trim(),
        photo_url: photoURL || '',
        batch: finalBatch,
        school_group: form.group || 'Computer Science',
        joining_date: form.joiningDate || new Date().toISOString().split('T')[0],
        is_active: true,
        role: 'member',
        notes: form.notes.trim(),
        updated_at: new Date().toISOString(),
      };

      // Check if profile already exists for this email
      const { data: existingProfile } = await supabase
        .from('members')
        .select('id, member_id')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existingProfile) {
        await supabase
          .from('members')
          .update(memberPayload)
          .eq('id', existingProfile.id);
        setRegisteredMemberId(existingProfile.member_id || memberId);
      } else {
        const { error: insertErr } = await supabase
          .from('members')
          .insert([memberPayload]);
        if (insertErr) throw insertErr;
        setRegisteredMemberId(memberId);
      }

      setSuccess('Registration successful! Now you have joined the association.');
      setTimeout(() => navigate('/'), 1200);

    } catch (err) {
      console.error('Registration error:', err);
      setError(err.message || 'Registration failed. Please check your details and try again.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-bg d-flex align-items-center justify-content-center min-vh-100 py-4 py-sm-5 px-2">
      <Container style={{ maxWidth: 580 }}>
        {/* Header with Official Emblem */}
        <div className="text-center mb-3 mb-sm-4">
          <div 
            className="rounded-circle overflow-hidden shadow-lg mx-auto mb-3"
            style={{
              width: 76, height: 76,
              border: '2px solid rgba(197, 155, 39, 0.75)',
              background: '#07090e'
            }}
          >
            <img src="/logo.png" alt="Emblem" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <h2 className="academic-title text-white mb-1" style={{ fontSize: 'clamp(1.5rem, 4vw, 1.85rem)' }}>Member Registration</h2>
          <p style={{ color: '#dfb74c', fontSize: '0.82rem', fontWeight: 500 }}>
            Sri Jayeandra Saraswathy Vidyaalayaa • Alumni Association
          </p>
        </div>

        <Card className="dark-card border-0 shadow-lg p-1 p-sm-3">
          <Card.Body className="p-3 p-sm-4">
            {success && (
              <div 
                className="p-4 mb-4 text-center rounded-4 shadow-lg animate__animated animate__fadeIn"
                style={{
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.14) 0%, rgba(7, 9, 14, 0.95) 100%)',
                  border: '1.5px solid rgba(16, 185, 129, 0.65)'
                }}
              >
                <div style={{ fontSize: '2.5rem', marginBottom: 8 }}>🎉</div>
                <h4 className="fw-bold text-white mb-2" style={{ fontFamily: 'Cinzel, Georgia, serif' }}>
                  Registration Successful!
                </h4>
                <p className="mb-2 text-success fw-bold" style={{ fontSize: '1.05rem' }}>
                  Now you have joined the association!
                </p>
                {registeredMemberId && (
                  <div 
                    className="badge px-3 py-2 rounded-pill my-2" 
                    style={{ 
                      background: '#07090e', 
                      color: '#dfb74c', 
                      border: '1.5px solid rgba(197, 155, 39, 0.5)',
                      fontSize: '0.92rem',
                      letterSpacing: '0.04em'
                    }}
                  >
                    Member ID: {registeredMemberId}
                  </div>
                )}
                <div className="text-white-50 small mt-3 d-flex align-items-center justify-content-center gap-2">
                  <Spinner animation="border" size="sm" variant="success" />
                  <span>Redirecting to Home page...</span>
                </div>
              </div>
            )}

            <Form onSubmit={handleSubmit}>
              {/* Profile Photo Area */}
              <div 
                className="p-3 mb-4 rounded-3 text-center"
                style={{
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px dashed rgba(197, 155, 39, 0.4)'
                }}
              >
                <div className="position-relative d-inline-block mb-2">
                  <div
                    className="rounded-circle overflow-hidden shadow-sm d-flex align-items-center justify-content-center"
                    style={{
                      width: 96,
                      height: 96,
                      margin: '0 auto',
                      background: '#07090e',
                      border: '2.5px solid #dfb74c'
                    }}
                  >
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt="Profile Preview"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <FaUser size={40} style={{ color: '#64748b' }} />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current && fileInputRef.current.click()}
                    className="position-absolute bottom-0 end-0 btn btn-sm rounded-circle d-flex align-items-center justify-content-center p-0"
                    style={{
                      width: 32,
                      height: 32,
                      background: '#dfb74c',
                      color: '#07090e',
                      border: '2px solid #07090e'
                    }}
                    title="Upload or Change Photo"
                  >
                    <FaCamera size={14} />
                  </button>
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png, image/jpeg, image/jpg, image/webp"
                  onChange={handlePhotoSelect}
                  style={{ display: 'none' }}
                />

                <div className="d-flex justify-content-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    className="btn-academic-outline py-1 px-3"
                    onClick={() => fileInputRef.current && fileInputRef.current.click()}
                    style={{ fontSize: '0.8rem' }}
                  >
                    <FaCamera className="me-1" /> {photoURL ? 'Change Photo' : 'Upload Profile Photo'}
                  </Button>
                  {photoURL && (
                    <Button
                      type="button"
                      variant="outline-danger"
                      size="sm"
                      className="py-1 px-2"
                      onClick={handleRemovePhoto}
                      style={{ fontSize: '0.8rem' }}
                      title="Remove Photo"
                    >
                      <FaTrash className="me-1" /> Remove
                    </Button>
                  )}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 6 }}>
                  Upload passport-size or casual photo (JPG, PNG). Resized automatically.
                </div>
                {photoError && (
                  <div className="text-danger small mt-1">{photoError}</div>
                )}
              </div>

              {/* Full Name */}
              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small text-white">Full Name *</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaUser style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    name="name"
                    type="text"
                    placeholder="Enter your full name"
                    value={form.name}
                    onChange={handleChange}
                    required
                  />
                </div>
              </Form.Group>

              {/* Email */}
              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small text-white">Email Address *</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaEnvelope style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    name="email"
                    type="email"
                    placeholder="name@example.com"
                    value={form.email}
                    onChange={handleChange}
                    required
                  />
                </div>
              </Form.Group>

              {/* Mobile Phone Number */}
              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small text-white">Mobile Phone Number</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaPhone style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    name="phone"
                    type="tel"
                    placeholder="10-digit mobile number"
                    value={form.phone}
                    onChange={handleChange}
                  />
                </div>
              </Form.Group>

              {/* Batch & Group Row */}
              <Row className="g-3 mb-3">
                <Col xs={12} sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-white d-flex align-items-center gap-1">
                      <FaGraduationCap style={{ color: '#dfb74c' }} /> Batch (e.g. 23-24) *
                    </Form.Label>
                    <Form.Select
                      name="batch"
                      value={form.batch}
                      onChange={handleChange}
                      style={{ background: '#07090e', borderColor: '#1f293d', color: '#f8fafc' }}
                      required
                    >
                      <option value="">-- Select Batch --</option>
                      {BATCH_OPTIONS.map(batchCode => (
                        <option key={batchCode} value={batchCode}>
                          {batchCode}
                        </option>
                      ))}
                      <option value="other">Other / Custom</option>
                    </Form.Select>
                  </Form.Group>
                </Col>

                <Col xs={12} sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-white d-flex align-items-center gap-1">
                      <FaLayerGroup style={{ color: '#dfb74c' }} /> School Group *
                    </Form.Label>
                    <Form.Select
                      name="group"
                      value={form.group}
                      onChange={handleChange}
                      style={{ background: '#07090e', borderColor: '#1f293d', color: '#f8fafc' }}
                    >
                      <option value="">-- Select Group --</option>
                      {SCHOOL_GROUPS.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </Form.Select>
                  </Form.Group>
                </Col>
              </Row>

              {form.batch === 'other' && (
                <Form.Group className="mb-3">
                  <Form.Label className="fw-semibold small text-white">Specify Custom Batch *</Form.Label>
                  <Form.Control
                    name="customBatch"
                    type="text"
                    placeholder="e.g. 1978-79 or Batch 1975"
                    value={form.customBatch}
                    onChange={handleChange}
                    required
                  />
                </Form.Group>
              )}

              {/* Date of Joining */}
              <Form.Group className="mb-3">
                <Form.Label className="fw-semibold small text-white">Date of Joining</Form.Label>
                <div className="input-group">
                  <span className="input-group-text">
                    <FaCalendarAlt style={{ color: '#dfb74c' }} />
                  </span>
                  <Form.Control
                    name="joiningDate"
                    type="date"
                    value={form.joiningDate}
                    onChange={handleChange}
                  />
                </div>
              </Form.Group>

              {/* Password Row */}
              <Row className="g-3 mb-3">
                <Col xs={12} sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-white">Password *</Form.Label>
                    <div className="input-group">
                      <span className="input-group-text">
                        <FaLock style={{ color: '#dfb74c' }} />
                      </span>
                      <Form.Control
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Min 6 chars"
                        value={form.password}
                        onChange={handleChange}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setShowPassword(!showPassword)}
                        style={{ borderColor: '#1f293d', color: '#94a3b8', background: '#0b101c' }}
                        title={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <FaEyeSlash size={14} /> : <FaEye size={14} />}
                      </button>
                    </div>
                  </Form.Group>
                </Col>
                <Col xs={12} sm={6}>
                  <Form.Group>
                    <Form.Label className="fw-semibold small text-white">Confirm Password *</Form.Label>
                    <div className="input-group">
                      <span className="input-group-text">
                        <FaLock style={{ color: '#dfb74c' }} />
                      </span>
                      <Form.Control
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        placeholder="Repeat password"
                        value={form.confirmPassword}
                        onChange={handleChange}
                        required
                      />
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        style={{ borderColor: '#1f293d', color: '#94a3b8', background: '#0b101c' }}
                        title={showConfirmPassword ? 'Hide password' : 'Show password'}
                      >
                        {showConfirmPassword ? <FaEyeSlash size={14} /> : <FaEye size={14} />}
                      </button>
                    </div>
                  </Form.Group>
                </Col>
              </Row>

              {/* Current Occupation */}
              <Form.Group className="mb-4">
                <Form.Label className="fw-semibold small text-white">Current Occupation / Remarks (Optional)</Form.Label>
                <Form.Control
                  as="textarea"
                  name="notes"
                  rows={2}
                  placeholder="e.g. Software Engineer at Bangalore / Pursuing MBA"
                  value={form.notes}
                  onChange={handleChange}
                />
              </Form.Group>

              {/* Monthly Contribution Notice */}
              <div className="rounded-3 p-3 mb-4 small" style={{ background: '#07090e', border: '1px solid rgba(255,255,255,0.06)' }}>
                <strong style={{ color: '#dfb74c' }}>Monthly Contribution:</strong> ₹100 per member every month, 
                audited and dedicated towards alumni welfare initiatives.
              </div>

              {/* Error Box */}
              {error && !success && (
                <div 
                  ref={errorRef}
                  className="rounded-3 p-3 mb-3 shadow"
                  style={{
                    background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.16), rgba(7, 9, 14, 0.95))',
                    border: '1.5px solid #ef4444'
                  }}
                >
                  <div className="d-flex align-items-start gap-2">
                    <FaExclamationTriangle size={20} style={{ color: '#ef4444', flexShrink: 0, marginTop: 2 }} />
                    <div className="w-100">
                      <div className="fw-bold text-white mb-1" style={{ fontSize: '0.94rem' }}>
                        Registration Notice
                      </div>
                      <div className="small mb-2" style={{ color: '#e2e8f0', lineHeight: 1.5 }}>
                        {error}
                      </div>
                      <div className="d-flex gap-2 flex-wrap pt-1">
                        <Link 
                          to="/member/login" 
                          className="btn btn-sm btn-warning text-dark fw-bold text-decoration-none px-3 py-1 d-inline-flex align-items-center gap-1"
                        >
                          👉 Sign In Now
                        </Link>
                        <Button
                          type="button"
                          variant="outline-light"
                          size="sm"
                          className="py-1 px-3"
                          style={{ fontSize: '0.8rem' }}
                          onClick={handleSendResetEmail}
                          disabled={resetSent}
                        >
                          {resetSent ? '✓ Reset Email Sent!' : 'Forgot Password? Send Reset Link'}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                className="btn-academic-gold w-100 py-3 d-flex align-items-center justify-content-center gap-2"
                disabled={loading}
              >
                {loading
                  ? <><Spinner size="sm" className="me-2" />Processing registration...</>
                  : <><FaUserPlus /> Complete Member Registration</>
                }
              </Button>
            </Form>

            <hr className="my-3 my-sm-4" style={{ borderColor: 'rgba(255,255,255,0.08)' }} />
            <div className="text-center">
              <p className="small mb-2" style={{ color: '#94a3b8' }}>Already have an enrolled account?</p>
              <Link to="/member/login" className="btn-academic-outline py-2 px-4 d-inline-block text-decoration-none" style={{ fontSize: '0.85rem' }}>
                Sign In
              </Link>
            </div>
          </Card.Body>
        </Card>

        <div className="text-center mt-3 mt-sm-4">
          <Link to="/" className="text-muted small text-decoration-none hover-underline">← Back to Home Page</Link>
        </div>
      </Container>
    </div>
  );
}
