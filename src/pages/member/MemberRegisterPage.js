import React, { useState, useRef } from 'react';
import { Container, Card, Form, Button, Spinner, Row, Col } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured, SUPABASE_CONFIG_ERROR } from '../../supabase';
import {
  generateMemberId,
  buildProfileDbColumns,
  safeMemberMutation,
} from '../../services/memberService';
import {
  SCHOOL_GROUPS,
  validateMemberProfileForm,
} from '../../services/profileSchema';
import ProfessionalStatusFields from '../../components/ProfessionalStatusFields';
import {
  FaUser, FaEnvelope, FaLock, FaPhone, FaCalendarAlt,
  FaUserPlus, FaCamera, FaTrash, FaGraduationCap, FaLayerGroup,
  FaExclamationTriangle, FaEye, FaEyeSlash, FaBriefcase, FaBirthdayCake, FaCheckCircle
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

const darkInputStyle = {};

function SectionHeader({ number, icon, title, subtitle }) {
  return (
    <div
      className="pb-2 mb-3 d-flex align-items-center justify-content-between flex-wrap gap-2"
      style={{ borderBottom: '1px solid var(--border-subtle)' }}
    >
      <div className="d-flex align-items-center gap-2">
        <span
          className="rounded-circle d-inline-flex align-items-center justify-content-center fw-bold"
          style={{
            width: 26,
            height: 26,
            fontSize: '0.78rem',
            background: 'rgba(118, 43, 55, 0.1)',
            color: 'var(--brand-maroon)',
            border: '1px solid rgba(118, 43, 55, 0.3)',
          }}
        >
          {number}
        </span>
        <span style={{ color: 'var(--brand-maroon)' }}>{icon}</span>
        <h3 className="h6 mb-0 fw-bold" style={{ color: 'var(--brand-navy)', letterSpacing: '0.01em' }}>
          {title}
        </h3>
      </div>
      {subtitle && <span className="small" style={{ color: 'var(--text-muted)' }}>{subtitle}</span>}
    </div>
  );
}

export default function MemberRegisterPage() {
  const [form, setForm] = useState({
    // Section 1: Personal
    name: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    // Section 2: Academic
    batch: '23-24',
    customBatch: '',
    group: 'Computer Science',
    joiningDate: new Date().toISOString().split('T')[0],
    institutionName: '',
    degree: '',
    department: '',
    expectedGraduationYear: '',
    registerNumber: '',
    // Section 3: Current Professional Status & dynamic fields
    currentStatus: '',
    currentYearOfStudy: '',
    collegeLocation: '',
    companyName: '',
    jobTitle: '',
    industry: '',
    workLocation: '',
    businessName: '',
    businessCategory: '',
    profession: '',
    startupName: '',
    specialization: '',
    skills: '',
    preferredJobDomain: '',
    currentOccupation: '',
    additionalDescription: '',
    professionalWebsite: '',
    notes: '',
    // Section 4: Account
    password: '',
    confirmPassword: '',
  });

  const [fieldErrors, setFieldErrors] = useState({});
  const [photoURL, setPhotoURL] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [success, setSuccess] = useState('');
  const [registeredMemberId, setRegisteredMemberId] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);
  const errorRef = useRef(null);
  const navigate = useNavigate();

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
      setError(e.message || 'Could not send reset email.');
    }
  }

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  function handleChange(e) {
    updateField(e.target.name, e.target.value);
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
    if (loading) return;

    if (isSupabaseConfigured === false) {
      setError(SUPABASE_CONFIG_ERROR);
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }

    setError('');
    setSuccess('');

    const { valid, errors, sanitized } = validateMemberProfileForm(form, {
      requirePassword: true,
      requireStatus: true,
      requireBatch: true,
    });

    if (!valid) {
      setFieldErrors(errors);
      const firstMsg = Object.values(errors)[0] || 'Please fix the highlighted fields.';
      setError(firstMsg);
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }

    setFieldErrors({});
    const finalBatch = sanitized.batch === 'other' ? (sanitized.customBatch.trim() || 'Alumni') : sanitized.batch;
    const cleanEmail = sanitized.email.trim().toLowerCase();
    setLoading(true);

    try {
      // 1. Sign up user with authoritative Supabase Auth
      let authUser = null;
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: form.password,
        options: {
          data: {
            display_name: sanitized.name.trim(),
          },
        },
      });

      if (signUpError) {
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
            throw new Error('This email is already registered with a different password. Please sign in or reset your password.');
          }
          authUser = loginData.user;
        } else {
          throw signUpError;
        }
      } else {
        authUser = signUpData.user;
      }

      // 2. Generate clean unique Member ID
      const memberId = await generateMemberId();

      // 3. Persist member record (never accepting admin-controlled fields)
      const profileCols = buildProfileDbColumns(sanitized);
      const memberPayload = {
        user_id: authUser ? authUser.id : null,
        member_id: memberId,
        name: sanitized.name.trim(),
        email: cleanEmail,
        phone: sanitized.phone.trim(),
        photo_url: photoURL || '',
        batch: finalBatch,
        school_group: sanitized.group || 'Computer Science',
        joining_date: sanitized.joiningDate || new Date().toISOString().split('T')[0],
        is_active: true,
        role: 'member',
        notes: (sanitized.notes || '').trim(),
        ...profileCols,
        updated_at: new Date().toISOString(),
      };

      const { data: existingProfile } = await supabase
        .from('members')
        .select('id, member_id')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existingProfile) {
        const updatePayload = { ...memberPayload };
        delete updatePayload.member_id;
        delete updatePayload.role;
        delete updatePayload.is_active;
        await safeMemberMutation('update', updatePayload, existingProfile.id);
        setRegisteredMemberId(existingProfile.member_id || memberId);
      } else {
        await safeMemberMutation('insert', memberPayload);
        setRegisteredMemberId(memberId);
      }

      setSuccess('Registration successful! Now you have joined the association.');
      setTimeout(() => navigate('/'), 1200);
    } catch (err) {
      setError(err.message || 'Registration failed. Please check your details and try again.');
      setTimeout(() => errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } finally {
      setLoading(false);
    }
  }

  const isStudentSelected = form.currentStatus === 'Student';

  return (
    <div className="auth-bg min-vh-100 py-4 py-sm-5 px-2 px-sm-3">
      <Container style={{ maxWidth: 1180 }}>
        {/* Header with Official Emblem */}
        <div className="text-center mb-3 mb-sm-4">
          <div
            className="rounded-circle overflow-hidden shadow-sm mx-auto mb-2"
            style={{
              width: 66,
              height: 66,
              border: '2px solid var(--brand-gold)',
              background: '#FFFFFF',
            }}
          >
            <img src="/logo.png" alt="Jayeandra Association Emblem" width={66} height={66} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </div>
          <h1 className="academic-title mb-1" style={{ fontSize: 'clamp(1.5rem, 4vw, 1.95rem)', color: 'var(--brand-navy)' }}>
            Member Registration
          </h1>
          <p className="mb-0" style={{ color: 'var(--brand-maroon)', fontSize: '0.88rem', fontWeight: 600 }}>
            Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School • Alumni Association
          </p>
        </div>

        {isSupabaseConfigured === false && (
          <div
            className="rounded-3 p-3 mb-4 d-flex align-items-start gap-2 small mx-auto"
            style={{
              maxWidth: 960,
              background: '#FEF2F2',
              border: '1px solid rgba(180, 35, 24, 0.35)',
              color: '#991B1B',
            }}
          >
            <FaExclamationTriangle size={18} style={{ color: 'var(--status-danger)', flexShrink: 0, marginTop: 2 }} />
            <span>{SUPABASE_CONFIG_ERROR}</span>
          </div>
        )}

        {success && (
          <div
            className="p-4 mb-4 text-center rounded-4 shadow-sm mx-auto"
            style={{
              maxWidth: 720,
              background: '#EEF5F0',
              border: '1.5px solid rgba(52, 70, 60, 0.45)',
            }}
          >
            <div
              className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
              style={{
                width: 56,
                height: 56,
                background: 'rgba(52, 70, 60, 0.14)',
                color: 'var(--brand-forest)',
                border: '1px solid rgba(52, 70, 60, 0.35)',
              }}
            >
              <FaCheckCircle size={26} />
            </div>
            <h2 className="h4 fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
              Registration Successful!
            </h2>
            <p className="mb-2 fw-bold" style={{ fontSize: '1.05rem', color: 'var(--brand-forest)' }}>
              Now you have joined the association!
            </p>
            {registeredMemberId && (
              <div
                className="badge px-3 py-2 rounded-pill my-2"
                style={{
                  background: '#FFFFFF',
                  color: 'var(--brand-navy)',
                  border: '1.5px solid rgba(195, 161, 92, 0.65)',
                  fontSize: '0.92rem',
                  letterSpacing: '0.04em',
                }}
              >
                Member ID: {registeredMemberId}
              </div>
            )}
            <div className="small mt-3 d-flex align-items-center justify-content-center gap-2" style={{ color: 'var(--text-muted)' }}>
              <Spinner animation="border" size="sm" variant="success" />
              <span>Redirecting to Home page…</span>
            </div>
          </div>
        )}

        <Form onSubmit={handleSubmit} noValidate>
          <Row className="g-4 align-items-stretch">
            {/* ═══════════════════════════════════════════════════════════════
                LEFT COLUMN — PART 1: Identity & Academic Background
               ═══════════════════════════════════════════════════════════════ */}
            <Col xs={12} lg={6}>
              <Card className="surface-card border-0 h-100">
                <Card.Body className="p-3 p-sm-4">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2" style={{ borderBottom: '2px solid rgba(195, 161, 92, 0.35)' }}>
                    <span className="badge rounded-pill px-3 py-1" style={{ background: 'var(--brand-navy)', color: '#F5F3ED', fontSize: '0.74rem', letterSpacing: '0.04em' }}>
                      PART 1 OF 2
                    </span>
                    <span className="small fw-semibold" style={{ color: 'var(--brand-maroon)' }}>
                      Personal &amp; School Details
                    </span>
                  </div>

                  {/* Compact Profile Photo Bar */}
                  <div
                    className="p-3 mb-3 rounded-3 d-flex flex-column flex-sm-row align-items-center gap-3 text-center text-sm-start"
                    style={{
                      background: '#FAF8F4',
                      border: '1.5px dashed rgba(195, 161, 92, 0.6)',
                    }}
                  >
                    <div className="position-relative flex-shrink-0">
                      <div
                        className="rounded-circle overflow-hidden shadow-sm d-flex align-items-center justify-content-center"
                        style={{
                          width: 72,
                          height: 72,
                          background: '#FFFFFF',
                          border: '2.5px solid var(--brand-gold)',
                        }}
                      >
                        {photoURL ? (
                          <img
                            src={photoURL}
                            alt="Profile Preview"
                            width={72}
                            height={72}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <FaUser size={28} style={{ color: 'var(--text-subtle)' }} />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current && fileInputRef.current.click()}
                        className="position-absolute bottom-0 end-0 btn btn-sm rounded-circle d-flex align-items-center justify-content-center p-0"
                        style={{
                          width: 26,
                          height: 26,
                          background: 'var(--brand-maroon)',
                          color: '#FFFFFF',
                          border: '2px solid #FFFFFF',
                        }}
                        title="Upload or Change Photo"
                        aria-label="Upload or change profile photo"
                      >
                        <FaCamera size={11} />
                      </button>
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      onChange={handlePhotoSelect}
                      style={{ display: 'none' }}
                    />

                    <div className="flex-grow-1">
                      <div className="d-flex justify-content-center justify-content-sm-start gap-2 flex-wrap mb-1">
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
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Optional passport or casual photo (JPG, PNG). Resized automatically.
                      </div>
                      {photoError && <div className="text-danger small mt-1">{photoError}</div>}
                    </div>
                  </div>

              {/* ── SECTION 1: Personal Information ────────────────────────────── */}
              <div className="ui-surface-subcard p-3 p-sm-4 rounded-3 mb-4">
                <SectionHeader
                  number="1"
                  icon={<FaUser size={14} />}
                  title="SECTION 1 – Personal Information"
                  subtitle="Fields marked * are required"
                />
                <Row className="g-3">
                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-name">
                      <Form.Label className="fw-semibold small">
                        Full Name <span className="text-danger">*</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaUser style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="name"
                          type="text"
                          placeholder="Enter your full name"
                          value={form.name}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.name)}
                          required
                        />
                      </div>
                      {fieldErrors.name && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.name}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-email">
                      <Form.Label className="fw-semibold small">
                        Email Address <span className="text-danger">*</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaEnvelope style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="email"
                          type="email"
                          placeholder="name@example.com"
                          value={form.email}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.email)}
                          required
                        />
                      </div>
                      {fieldErrors.email && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.email}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-phone">
                      <Form.Label className="fw-semibold small">
                        Mobile Number <span className="text-danger">*</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaPhone style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="phone"
                          type="tel"
                          placeholder="10-digit number"
                          value={form.phone}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.phone)}
                          required
                        />
                      </div>
                      {fieldErrors.phone && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.phone}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-dob">
                      <Form.Label className="fw-semibold small d-flex justify-content-between">
                        <span>Date of Birth</span>
                        <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaBirthdayCake style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="dateOfBirth"
                          type="date"
                          value={form.dateOfBirth}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.dateOfBirth)}
                        />
                      </div>
                      {fieldErrors.dateOfBirth && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.dateOfBirth}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>
                </Row>
              </div>

              {/* ── SECTION 2: Academic Information ────────────────────────────── */}
              <div className="ui-surface-subcard p-3 p-sm-4 rounded-3 mb-0">
                <SectionHeader
                  number="2"
                  icon={<FaGraduationCap size={15} />}
                  title="SECTION 2 – Academic Information"
                  subtitle="School batch & higher education"
                />
                <Row className="g-3">
                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-batch">
                      <Form.Label className="fw-semibold small d-flex align-items-center gap-1">
                        <FaGraduationCap style={{ color: 'var(--brand-maroon)' }} /> School Batch (e.g. 23-24){' '}
                        <span className="text-danger">*</span>
                      </Form.Label>
                      <Form.Select
                        name="batch"
                        value={form.batch}
                        onChange={handleChange}
                        isInvalid={Boolean(fieldErrors.batch)}
                        style={darkInputStyle}
                        required
                      >
                        <option value="">-- Select Batch --</option>
                        {BATCH_OPTIONS.map((batchCode) => (
                          <option key={batchCode} value={batchCode}>
                            {batchCode}
                          </option>
                        ))}
                        <option value="other">Other / Custom</option>
                      </Form.Select>
                      {fieldErrors.batch && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.batch}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-group">
                      <Form.Label className="fw-semibold small d-flex align-items-center gap-1">
                        <FaLayerGroup style={{ color: 'var(--brand-maroon)' }} /> School Group{' '}
                        <span className="text-danger">*</span>
                      </Form.Label>
                      <Form.Select
                        name="group"
                        value={form.group}
                        onChange={handleChange}
                        isInvalid={Boolean(fieldErrors.group)}
                        style={darkInputStyle}
                        required
                      >
                        <option value="">-- Select Group --</option>
                        {SCHOOL_GROUPS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </Form.Select>
                      {fieldErrors.group && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.group}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  {form.batch === 'other' && (
                    <Col xs={12}>
                      <Form.Group controlId="reg-customBatch">
                        <Form.Label className="fw-semibold small">
                          Specify Custom Batch <span className="text-danger">*</span>
                        </Form.Label>
                        <Form.Control
                          name="customBatch"
                          type="text"
                          placeholder="e.g. 1978-79 or Batch 1975"
                          value={form.customBatch}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.customBatch)}
                          style={darkInputStyle}
                          required
                        />
                        {fieldErrors.customBatch && (
                          <Form.Control.Feedback type="invalid" className="d-block">
                            {fieldErrors.customBatch}
                          </Form.Control.Feedback>
                        )}
                      </Form.Group>
                    </Col>
                  )}

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-joiningDate">
                      <Form.Label className="fw-semibold small d-flex justify-content-between">
                        <span>Association Joining Date</span>
                        <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Default Today</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaCalendarAlt style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="joiningDate"
                          type="date"
                          value={form.joiningDate}
                          onChange={handleChange}
                        />
                      </div>
                    </Form.Group>
                  </Col>

                  {isStudentSelected ? (
                    <Col xs={12} sm={6} className="d-flex align-items-center">
                      <div
                        className="small p-2 rounded-3 w-100"
                        style={{
                          background: 'rgba(195, 161, 92, 0.14)',
                          border: '1px solid rgba(195, 161, 92, 0.45)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Your current college, degree, department, and expected graduation year are collected under{' '}
                        <strong style={{ color: 'var(--brand-navy)' }}>Student Details</strong> below.
                      </div>
                    </Col>
                  ) : (
                    <>
                      <Col xs={12} sm={6}>
                        <Form.Group controlId="reg-institutionName">
                          <Form.Label className="fw-semibold small d-flex justify-content-between">
                            <span>College / Institution</span>
                            <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                          </Form.Label>
                          <Form.Control
                            name="institutionName"
                            type="text"
                            placeholder="e.g. Anna University / NIT Trichy"
                            value={form.institutionName}
                            onChange={handleChange}
                            style={darkInputStyle}
                          />
                        </Form.Group>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Group controlId="reg-degree">
                          <Form.Label className="fw-semibold small d-flex justify-content-between">
                            <span>Degree / Course</span>
                            <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                          </Form.Label>
                          <Form.Control
                            name="degree"
                            type="text"
                            placeholder="e.g. B.E. / B.Com / M.Sc"
                            value={form.degree}
                            onChange={handleChange}
                            style={darkInputStyle}
                          />
                        </Form.Group>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Group controlId="reg-department">
                          <Form.Label className="fw-semibold small d-flex justify-content-between">
                            <span>Department</span>
                            <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                          </Form.Label>
                          <Form.Control
                            name="department"
                            type="text"
                            placeholder="e.g. Computer Science / Commerce"
                            value={form.department}
                            onChange={handleChange}
                            style={darkInputStyle}
                          />
                        </Form.Group>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Group controlId="reg-expectedGraduationYear">
                          <Form.Label className="fw-semibold small d-flex justify-content-between">
                            <span>Graduation Year</span>
                            <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                          </Form.Label>
                          <Form.Control
                            name="expectedGraduationYear"
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="e.g. 2024"
                            value={form.expectedGraduationYear}
                            onChange={handleChange}
                            isInvalid={Boolean(fieldErrors.expectedGraduationYear)}
                            style={darkInputStyle}
                          />
                          {fieldErrors.expectedGraduationYear && (
                            <Form.Control.Feedback type="invalid" className="d-block">
                              {fieldErrors.expectedGraduationYear}
                            </Form.Control.Feedback>
                          )}
                        </Form.Group>
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Group controlId="reg-registerNumber">
                          <Form.Label className="fw-semibold small d-flex justify-content-between">
                            <span>Register Number</span>
                            <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                          </Form.Label>
                          <Form.Control
                            name="registerNumber"
                            type="text"
                            placeholder="College / University Register No."
                            value={form.registerNumber}
                            onChange={handleChange}
                            style={darkInputStyle}
                          />
                        </Form.Group>
                      </Col>
                    </>
                  )}
                </Row>
              </div>

              {/* ── SECTION 3: Current Professional Information ──────────────── */}
              </Card.Body>
              </Card>
            </Col>

            {/* ═══════════════════════════════════════════════════════════════
                RIGHT COLUMN — PART 2: Career Status, Account & Submit
               ═══════════════════════════════════════════════════════════════ */}
            <Col xs={12} lg={6}>
              <Card className="surface-card border-0 h-100">
                <Card.Body className="p-3 p-sm-4 d-flex flex-column">
                  <div className="d-flex align-items-center justify-content-between mb-3 pb-2" style={{ borderBottom: '2px solid rgba(195, 161, 92, 0.35)' }}>
                    <span className="badge rounded-pill px-3 py-1" style={{ background: 'var(--brand-maroon)', color: '#F5F3ED', fontSize: '0.74rem', letterSpacing: '0.04em' }}>
                      PART 2 OF 2
                    </span>
                    <span className="small fw-semibold" style={{ color: 'var(--brand-navy)' }}>
                      Career Profile &amp; Account Setup
                    </span>
                  </div>

                  {/* ── SECTION 3: Current Professional Information ──────────────── */}
                  <div className="ui-surface-subcard p-3 p-sm-4 rounded-3 mb-3">
                <SectionHeader
                  number="3"
                  icon={<FaBriefcase size={14} />}
                  title="SECTION 3 – Current Professional Information"
                  subtitle="Tailored to your status"
                />

                <ProfessionalStatusFields
                  form={form}
                  onFieldChange={updateField}
                  fieldErrors={fieldErrors}
                  idPrefix="reg-prof"
                />

                <Form.Group className="mt-3" controlId="reg-notes">
                  <Form.Label className="fw-semibold small d-flex justify-content-between">
                    <span>General Remarks / Alumni Bio</span>
                    <span style={{ color: 'var(--text-subtle)', fontSize: '0.72rem' }}>Optional</span>
                  </Form.Label>
                  <Form.Control
                    as="textarea"
                    name="notes"
                    rows={2}
                    placeholder="Any short note or city you would like fellow alumni to see"
                    value={form.notes}
                    onChange={handleChange}
                    style={darkInputStyle}
                  />
                </Form.Group>
              </div>

              {/* ── SECTION 4: Account Information ───────────────────────────── */}
              <div className="ui-surface-subcard p-3 p-sm-4 rounded-3 mb-4">
                <SectionHeader
                  number="4"
                  icon={<FaLock size={14} />}
                  title="SECTION 4 – Account Information"
                  subtitle="Secure portal login"
                />
                <Row className="g-3">
                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-password">
                      <Form.Label className="fw-semibold small">
                        Password <span className="text-danger">*</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaLock style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Min 6 characters"
                          value={form.password}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.password)}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => setShowPassword(!showPassword)}
                          style={{ borderColor: 'var(--border-input)', color: 'var(--text-muted)', background: 'var(--bg-ivory-soft)', minWidth: 44 }}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <FaEyeSlash size={14} /> : <FaEye size={14} />}
                        </button>
                      </div>
                      {fieldErrors.password && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.password}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>

                  <Col xs={12} sm={6}>
                    <Form.Group controlId="reg-confirmPassword">
                      <Form.Label className="fw-semibold small">
                        Confirm Password <span className="text-danger">*</span>
                      </Form.Label>
                      <div className="input-group">
                        <span className="input-group-text">
                          <FaLock style={{ color: 'var(--brand-maroon)' }} />
                        </span>
                        <Form.Control
                          name="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Re-enter password"
                          value={form.confirmPassword}
                          onChange={handleChange}
                          isInvalid={Boolean(fieldErrors.confirmPassword)}
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          style={{ borderColor: 'var(--border-input)', color: 'var(--text-muted)', background: 'var(--bg-ivory-soft)', minWidth: 44 }}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showConfirmPassword ? <FaEyeSlash size={14} /> : <FaEye size={14} />}
                        </button>
                      </div>
                      {fieldErrors.confirmPassword && (
                        <Form.Control.Feedback type="invalid" className="d-block">
                          {fieldErrors.confirmPassword}
                        </Form.Control.Feedback>
                      )}
                    </Form.Group>
                  </Col>
                </Row>
              </div>

              <div className="mt-auto pt-1">
                {/* Voluntary Contribution Notice */}
                <div
                  className="rounded-3 p-3 mb-3 small"
                  style={{
                    background: 'rgba(195, 161, 92, 0.14)',
                    border: '1px solid rgba(195, 161, 92, 0.45)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <strong style={{ color: 'var(--brand-navy)' }}>Voluntary Contribution (Optional):</strong> Interested alumni
                  may contribute any amount they wish towards welfare initiatives—100% self-interest with no pending fees or reminders.
                </div>

                {/* Error Box */}
                {error && !success && (
                  <div
                    ref={errorRef}
                    className="rounded-3 p-3 mb-3 shadow-sm"
                    role="alert"
                    style={{
                      background: '#FEF2F2',
                      border: '1px solid rgba(180, 35, 24, 0.4)',
                    }}
                  >
                    <div className="d-flex align-items-start gap-2">
                      <FaExclamationTriangle size={20} style={{ color: 'var(--status-danger)', flexShrink: 0, marginTop: 2 }} />
                      <div className="w-100">
                        <div className="fw-bold mb-1" style={{ fontSize: '0.94rem', color: '#991B1B' }}>
                          Registration Notice
                        </div>
                        <div className="small mb-2" style={{ color: '#7F1D1D', lineHeight: 1.5 }}>
                          {error}
                        </div>
                        <div className="d-flex gap-2 flex-wrap pt-1">
                          <Link
                            to="/member/login"
                            className="btn btn-sm btn-academic-gold text-decoration-none px-3 py-1 d-inline-flex align-items-center gap-1"
                          >
                            Sign In Now
                          </Link>
                          <Button
                            type="button"
                            variant="outline-secondary"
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
                  {loading ? (
                    <>
                      <Spinner size="sm" className="me-2" />
                      Processing registration…
                    </>
                  ) : (
                    <>
                      <FaUserPlus /> Complete Member Registration
                    </>
                  )}
                </Button>

                <hr className="my-3" style={{ borderColor: 'var(--border-subtle)' }} />
                <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
                  <span className="small mb-0" style={{ color: 'var(--text-muted)' }}>
                    Already have an enrolled account?
                  </span>
                  <Link
                    to="/member/login"
                    className="btn-academic-outline py-1 px-4 d-inline-block text-decoration-none"
                    style={{ fontSize: '0.84rem' }}
                  >
                    Sign In
                  </Link>
                </div>
              </div>
                </Card.Body>
              </Card>
            </Col>
          </Row>
        </Form>

        <div className="text-center mt-3 mt-sm-4">
          <Link to="/" className="small text-decoration-none fw-medium" style={{ color: 'var(--brand-navy)' }}>
            ← Back to Home Page
          </Link>
        </div>
      </Container>
    </div>
  );
}
