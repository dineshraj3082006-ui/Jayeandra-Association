import React, { useState, useEffect } from 'react';
import {
  Row, Col, Table, Button, Form,
  Modal, Alert, InputGroup, Badge, Spinner
} from 'react-bootstrap';
import AdminShell from './AdminShell';
import {
  subscribeToMembers, getAllMembers, addMember, updateMember,
  deactivateMember, reactivateMember, deleteMember
} from '../../services/memberService';
import { FaPlus, FaEdit, FaUserSlash, FaUserCheck, FaTrash, FaSearch, FaEye } from 'react-icons/fa';
import {
  CURRENT_STATUS_OPTIONS,
  getMemberHeadline,
  sanitizeProfileByStatus,
} from '../../services/profileSchema';
import ProfessionalStatusFields from '../../components/ProfessionalStatusFields';
import MemberProfileDetailsGrid from '../../components/MemberProfileDetailsGrid';
import { formatDate } from '../../utils/formatters';

const EMPTY_FORM = {
  name: '',
  phone: '',
  email: '',
  dateOfBirth: '',
  batch: '23-24',
  group: 'Computer Science',
  joiningDate: new Date().toISOString().split('T')[0],
  institutionName: '',
  degree: '',
  department: '',
  expectedGraduationYear: '',
  registerNumber: '',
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
  photoURL: '',
};

function MemberModal({ show, onHide, onSave, initial, loading, error }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);

  useEffect(() => {
    setForm(initial ? { ...EMPTY_FORM, ...initial } : EMPTY_FORM);
  }, [initial, show]);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSave(sanitizeProfileByStatus(form));
  }

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton closeVariant="white">
        <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
          {initial ? <><FaEdit style={{ color: 'var(--brand-gold)' }} /> Edit Member Profile</> : <><FaPlus style={{ color: 'var(--brand-gold)' }} /> Add New Member</>}
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}
          <Row className="g-3">
            <Col xs={12}>
              <Form.Label className="fw-semibold small">Full Name *</Form.Label>
              <Form.Control
                required
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Ramesh Kumar"
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">Phone *</Form.Label>
              <Form.Control
                required
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="9944759759"
                maxLength={15}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">Email</Form.Label>
              <Form.Control
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="ramesh@example.com"
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">Batch (e.g. 23-24)</Form.Label>
              <Form.Control
                value={form.batch || ''}
                onChange={(e) => set('batch', e.target.value)}
                placeholder="23-24"
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">School Group</Form.Label>
              <Form.Select
                value={form.group || ''}
                onChange={(e) => set('group', e.target.value)}
              >
                <option value="">-- Select Group --</option>
                <option value="Computer Science">Computer Science</option>
                <option value="Commerce">Commerce</option>
                <option value="Bio Maths">Bio Maths</option>
                <option value="Pure Science">Pure Science</option>
              </Form.Select>
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">Date of Birth</Form.Label>
              <Form.Control
                type="date"
                value={form.dateOfBirth || ''}
                onChange={(e) => set('dateOfBirth', e.target.value)}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small">Joining Date</Form.Label>
              <Form.Control
                type="date"
                value={form.joiningDate}
                onChange={(e) => set('joiningDate', e.target.value)}
              />
            </Col>
            {form.currentStatus !== 'Student' && (
              <>
                <Col xs={12} sm={6}>
                  <Form.Label className="fw-semibold small">College / Institution</Form.Label>
                  <Form.Control
                    value={form.institutionName || ''}
                    onChange={(e) => set('institutionName', e.target.value)}
                    placeholder="Optional college name"
                  />
                </Col>
                <Col xs={12} sm={6}>
                  <Form.Label className="fw-semibold small">Degree / Department</Form.Label>
                  <Row className="g-2">
                    <Col xs={6}>
                      <Form.Control
                        value={form.degree || ''}
                        onChange={(e) => set('degree', e.target.value)}
                        placeholder="Degree"
                      />
                    </Col>
                    <Col xs={6}>
                      <Form.Control
                        value={form.department || ''}
                        onChange={(e) => set('department', e.target.value)}
                        placeholder="Department"
                      />
                    </Col>
                  </Row>
                </Col>
              </>
            )}
            <Col xs={12}>
              <ProfessionalStatusFields
                form={form}
                onFieldChange={set}
                idPrefix="admin-modal"
                compact
              />
            </Col>
            <Col xs={12}>
              <Form.Label className="fw-semibold small">Notes / Remarks</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Batch 2018, Science group, Software Engineer, etc."
              />
            </Col>
          </Row>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={onHide} className="rounded-3">
            Cancel
          </Button>
          <Button
            type="submit"
            className="btn-academic-gold py-2 px-4 rounded-3"
            size="sm"
            disabled={loading}
          >
            {loading ? <Spinner animation="border" size="sm" /> : initial ? 'Update Member' : 'Add Member'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

export default function MemberManagement() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState('all');
  const [filterGroup, setFilterGroup] = useState('all');
  const [filterProfStatus, setFilterProfStatus] = useState('all');
  const [viewMember, setViewMember] = useState(null);

  const [showModal, setShowModal] = useState(false);
  const [editMember, setEditMember] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');

  const [deletingMember, setDeletingMember] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deactivatingMember, setDeactivatingMember] = useState(null);
  const [deactivateLoading, setDeactivateLoading] = useState(false);

  async function refreshMembersList() {
    try {
      const latest = await getAllMembers();
      setMembers(latest);
    } catch {
      // Realtime subscription also updates state
    }
  }

  useEffect(() => {
    const unsub = subscribeToMembers((data) => {
      setMembers(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  function showSuccess(msg) {
    setActionErr('');
    setActionMsg(msg);
    setTimeout(() => setActionMsg(''), 4000);
  }

  function showError(msg) {
    setActionMsg('');
    setActionErr(msg);
  }

  function openEdit(member) {
    setEditMember(member);
    setModalError('');
    setShowModal(true);
  }

  async function handleSave(formData) {
    setModalLoading(true);
    setModalError('');
    try {
      if (editMember) {
        const updated = await updateMember(editMember.id, formData);
        setMembers((prev) => prev.map((m) => (m.id === editMember.id ? updated : m)));
        showSuccess(`Member ${formData.name} updated successfully.`);
      } else {
        const res = await addMember(formData);
        if (res.member) {
          setMembers((prev) => [...prev, res.member]);
        }
        showSuccess(`New member created with ID: ${res.memberId}`);
      }
      await refreshMembersList();
      setShowModal(false);
      setEditMember(null);
    } catch (err) {
      setModalError(err.message || 'Operation failed.');
    } finally {
      setModalLoading(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivatingMember || deactivateLoading) return;
    const member = deactivatingMember;
    setDeactivateLoading(true);
    try {
      await deactivateMember(member.id);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, isActive: false } : m)));
      await refreshMembersList();
      showSuccess(`${member.name} deactivated.`);
      setDeactivatingMember(null);
    } catch (err) {
      showError(err.message || 'Could not deactivate member.');
      setDeactivatingMember(null);
    } finally {
      setDeactivateLoading(false);
    }
  }

  async function handleReactivate(member) {
    try {
      await reactivateMember(member.id);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, isActive: true } : m)));
      await refreshMembersList();
      showSuccess(`${member.name} reactivated.`);
    } catch (err) {
      showError(err.message || 'Could not reactivate member.');
    }
  }

  async function handleDelete() {
    if (!deletingMember || deleteLoading) return;
    const target = deletingMember;
    setDeleteLoading(true);
    try {
      await deleteMember(target.id);
      setMembers((prev) => prev.filter((m) => m.id !== target.id));
      await refreshMembersList();
      showSuccess(`${target.name} permanently deleted.`);
      setShowDeleteConfirm(false);
      setDeletingMember(null);
    } catch (err) {
      showError('Error deleting member: ' + err.message);
      setShowDeleteConfirm(false);
    } finally {
      setDeleteLoading(false);
    }
  }

  const filtered = members
    .filter((m) => {
      if (filterActive === 'active') return m.isActive;
      if (filterActive === 'inactive') return !m.isActive;
      return true;
    })
    .filter((m) => (filterGroup === 'all' ? true : (m.group || '') === filterGroup))
    .filter((m) => (filterProfStatus === 'all' ? true : (m.currentStatus || '') === filterProfStatus))
    .filter((m) => {
      const q = search.toLowerCase();
      return (
        !q ||
        m.name?.toLowerCase().includes(q) ||
        m.memberId?.toLowerCase().includes(q) ||
        m.email?.toLowerCase().includes(q) ||
        m.batch?.toLowerCase().includes(q) ||
        m.currentStatus?.toLowerCase().includes(q) ||
        m.institutionName?.toLowerCase().includes(q) ||
        m.department?.toLowerCase().includes(q) ||
        m.companyName?.toLowerCase().includes(q) ||
        m.jobTitle?.toLowerCase().includes(q) ||
        m.businessName?.toLowerCase().includes(q) ||
        m.startupName?.toLowerCase().includes(q) ||
        m.phone?.includes(q)
      );
    });

  return (
    <AdminShell
      activeKey="members"
      headerTitle="Member Directory Management"
      headerSubtitle={`${members.filter((m) => m.isActive).length} active members • Add, modify, or archive members`}
      headerActions={
        <Button
          className="btn-academic-gold d-inline-flex align-items-center gap-2 px-3 py-2 btn-sm"
          style={{ minHeight: 38 }}
          onClick={() => { setEditMember(null); setShowModal(true); setModalError(''); }}
        >
          <FaPlus /> Add New Member
        </Button>
      }
    >
      {actionMsg && (
        <Alert variant="success" className="mb-3 py-2" dismissible onClose={() => setActionMsg('')}>
          {actionMsg}
        </Alert>
      )}
      {actionErr && (
        <Alert variant="danger" className="mb-3 py-2" dismissible onClose={() => setActionErr('')} role="alert">
          {actionErr}
        </Alert>
      )}

      {/* ── Filter Bar ── */}
      <div className="surface-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={4}>
            <Form.Label className="fw-semibold small">Search Members</Form.Label>
            <InputGroup>
              <InputGroup.Text>
                <FaSearch style={{ color: 'var(--brand-maroon)' }} />
              </InputGroup.Text>
              <Form.Control
                placeholder="Name, ID, college, company, status…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
          </Col>
          <Col xs={6} md={2}>
            <Form.Label className="fw-semibold small">School Group</Form.Label>
            <Form.Select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
            >
              <option value="all">All Groups</option>
              <option value="Computer Science">Computer Science</option>
              <option value="Commerce">Commerce</option>
              <option value="Bio Maths">Bio Maths</option>
              <option value="Pure Science">Pure Science</option>
            </Form.Select>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="fw-semibold small">Professional Status</Form.Label>
            <Form.Select
              value={filterProfStatus}
              onChange={(e) => setFilterProfStatus(e.target.value)}
            >
              <option value="all">All Statuses</option>
              {CURRENT_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </Form.Select>
          </Col>
          <Col xs={12} md={3}>
            <Form.Label className="fw-semibold small">Account Status</Form.Label>
            <Form.Select
              value={filterActive}
              onChange={(e) => setFilterActive(e.target.value)}
            >
              <option value="all">All Members ({members.length})</option>
              <option value="active">Active Only ({members.filter(m => m.isActive).length})</option>
              <option value="inactive">Inactive Only ({members.filter(m => !m.isActive).length})</option>
            </Form.Select>
          </Col>
        </Row>
      </div>

      {/* ── Table ── */}
      <div className="surface-card">
        <div className="ui-table-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span className="fw-bold text-white" style={{ fontSize: '0.96rem' }}>Alumni Members Roster</span>
          <small>{filtered.length} member{filtered.length !== 1 ? 's' : ''}</small>
        </div>

        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" style={{ color: 'var(--brand-maroon)' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="ui-empty-state small">
            No members match your search or filter criteria.
          </div>
        ) : (
          <>
            {/* Mobile Card List (Zero Horizontal Scroll) */}
            <div className="d-md-none p-3 d-flex flex-column gap-3">
              {filtered.map((member) => (
                <div
                  key={`mob-${member.id}`}
                  className="ui-surface-subcard p-3 rounded-3"
                >
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div className="d-flex align-items-center gap-2 overflow-hidden">
                      {member.photoURL && (
                        <img
                          src={member.photoURL}
                          alt={member.name}
                          width={38}
                          height={38}
                          className="rounded-circle flex-shrink-0"
                          style={{ width: 38, height: 38, objectFit: 'cover', border: '1.5px solid var(--brand-gold)' }}
                        />
                      )}
                      <div className="overflow-hidden">
                        <div className="fw-bold text-truncate" style={{ color: 'var(--brand-navy)' }}>{member.name}</div>
                        <div className="d-flex align-items-center flex-wrap gap-1 mt-1">
                          <code style={{ color: 'var(--brand-maroon)', background: 'rgba(118, 43, 55, 0.08)', padding: '1px 6px', borderRadius: 4, fontSize: '0.74rem', fontWeight: 600 }}>
                            {member.memberId}
                          </code>
                          {member.batch && (
                            <span className="badge px-2 py-0" style={{ background: 'rgba(195, 161, 92, 0.2)', color: 'var(--brand-navy)', fontSize: '0.7rem' }}>
                              Batch {member.batch}
                            </span>
                          )}
                          {member.currentStatus && (
                            <span className="badge px-2 py-0" style={{ background: 'rgba(23, 43, 70, 0.08)', color: 'var(--brand-navy)', fontSize: '0.7rem' }}>
                              {member.currentStatus}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <Badge bg={member.isActive ? 'success' : 'secondary'} pill style={{ fontSize: '0.7rem' }}>
                      {member.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>

                  {member.currentStatus && (
                    <div className="small mb-2" style={{ color: 'var(--text-muted)' }}>{getMemberHeadline(member)}</div>
                  )}
                  <div className="small text-break mb-3" style={{ color: 'var(--text-muted)' }}>
                    {member.phone || '—'} {member.email ? `• ${member.email}` : ''}
                  </div>

                  <div className="d-flex flex-wrap gap-2">
                    <Button
                      variant="outline-secondary"
                      size="sm"
                      onClick={() => setViewMember(member)}
                      style={{ minHeight: 40, flex: '1 1 auto' }}
                    >
                      <FaEye className="me-1" /> View
                    </Button>
                    <Button
                      variant="outline-dark"
                      size="sm"
                      onClick={() => openEdit(member)}
                      style={{ minHeight: 40, flex: '1 1 auto' }}
                    >
                      <FaEdit className="me-1" /> Edit
                    </Button>
                    {member.isActive ? (
                      <Button
                        variant="outline-secondary"
                        size="sm"
                        aria-label={`Deactivate ${member.name}`}
                        onClick={() => setDeactivatingMember(member)}
                        style={{ minHeight: 40, minWidth: 44 }}
                      >
                        <FaUserSlash />
                      </Button>
                    ) : (
                      <Button
                        variant="outline-success"
                        size="sm"
                        aria-label={`Reactivate ${member.name}`}
                        onClick={() => handleReactivate(member)}
                        style={{ minHeight: 40, minWidth: 44 }}
                      >
                        <FaUserCheck />
                      </Button>
                    )}
                    <Button
                      variant="outline-danger"
                      size="sm"
                      aria-label={`Delete ${member.name}`}
                      onClick={() => { setDeletingMember(member); setShowDeleteConfirm(true); }}
                      style={{ minHeight: 40, minWidth: 44 }}
                    >
                      <FaTrash />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="table-responsive ui-table-scroll d-none d-md-block">
              <Table hover className="table-dark-custom mb-0">
                <thead>
                  <tr>
                    <th>Member ID</th>
                    <th style={{ minWidth: 160 }}>Name</th>
                    <th>Phone</th>
                    <th>Email</th>
                    <th>Joined</th>
                    <th className="text-center">Status</th>
                    <th className="text-center" style={{ minWidth: 150 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((member) => (
                    <tr key={member.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <code style={{ color: 'var(--brand-maroon)', background: 'rgba(118, 43, 55, 0.08)', padding: '3px 8px', borderRadius: 6, fontSize: '0.82rem', fontWeight: 600 }}>
                          {member.memberId}
                        </code>
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {member.photoURL ? (
                            <img
                              src={member.photoURL}
                              alt={member.name}
                              width={34}
                              height={34}
                              className="rounded-circle flex-shrink-0"
                              style={{ width: 34, height: 34, objectFit: 'cover', border: '1.5px solid var(--brand-gold)' }}
                            />
                          ) : null}
                          <div className="text-truncate" style={{ maxWidth: 220 }}>
                            <div className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>{member.name}</div>
                            <div className="d-flex align-items-center flex-wrap gap-1 mt-1">
                              {member.batch && (
                                <span className="badge px-2 py-0" style={{ background: 'rgba(195, 161, 92, 0.2)', color: 'var(--brand-navy)', fontSize: '0.7rem' }}>
                                  Batch {member.batch}
                                </span>
                              )}
                              {member.currentStatus && (
                                <span className="badge px-2 py-0" style={{ background: 'rgba(23, 43, 70, 0.08)', color: 'var(--brand-navy)', fontSize: '0.7rem' }}>
                                  {member.currentStatus}
                                </span>
                              )}
                            </div>
                            {member.currentStatus && (
                              <div className="small text-truncate mt-1" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                {getMemberHeadline(member)}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="small tabular-nums" style={{ whiteSpace: 'nowrap' }}>{member.phone || '—'}</td>
                      <td className="small" style={{ color: 'var(--text-muted)' }}>{member.email || '—'}</td>
                      <td className="small tabular-nums" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatDate(member.joiningDate)}
                      </td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        <Badge bg={member.isActive ? 'success' : 'secondary'} pill style={{ fontSize: '0.75rem' }}>
                          {member.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        <div className="d-flex justify-content-center gap-1 gap-sm-2">
                          <Button
                            variant="outline-secondary"
                            size="sm"
                            aria-label={`View details for ${member.name}`}
                            title="View Full Academic & Professional Details"
                            onClick={() => setViewMember(member)}
                            style={{ padding: '6px 9px' }}
                          >
                            <FaEye />
                          </Button>
                          <Button
                            variant="outline-dark"
                            size="sm"
                            aria-label={`Edit ${member.name}`}
                            title="Edit Member"
                            onClick={() => openEdit(member)}
                            style={{ padding: '6px 9px' }}
                          >
                            <FaEdit />
                          </Button>
                          {member.isActive ? (
                            <Button
                              variant="outline-secondary"
                              size="sm"
                              aria-label={`Deactivate ${member.name}`}
                              title="Deactivate"
                              onClick={() => setDeactivatingMember(member)}
                              style={{ padding: '6px 9px' }}
                            >
                              <FaUserSlash />
                            </Button>
                          ) : (
                            <Button
                              variant="outline-success"
                              size="sm"
                              aria-label={`Reactivate ${member.name}`}
                              title="Reactivate"
                              onClick={() => handleReactivate(member)}
                              style={{ padding: '6px 9px' }}
                            >
                              <FaUserCheck />
                            </Button>
                          )}
                          <Button
                            variant="outline-danger"
                            size="sm"
                            aria-label={`Delete ${member.name}`}
                            title="Delete permanently"
                            onClick={() => { setDeletingMember(member); setShowDeleteConfirm(true); }}
                            style={{ padding: '6px 9px' }}
                          >
                            <FaTrash />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </div>

      {/* Deactivate Confirm Modal */}
      <Modal show={Boolean(deactivatingMember)} onHide={() => setDeactivatingMember(null)} centered>
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 text-white">Deactivate Member?</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Are you sure you want to deactivate <strong>{deactivatingMember?.name}</strong>? You can reactivate them later.
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" disabled={deactivateLoading} onClick={() => setDeactivatingMember(null)}>
            Cancel
          </Button>
          <Button variant="warning" size="sm" disabled={deactivateLoading} onClick={confirmDeactivate}>
            {deactivateLoading ? <Spinner animation="border" size="sm" /> : 'Deactivate'}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal show={showDeleteConfirm} onHide={() => setShowDeleteConfirm(false)} centered>
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
            <FaTrash size={16} style={{ color: 'var(--brand-gold)' }} /> Confirm Delete
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Are you sure you want to permanently delete <strong>{deletingMember?.name}</strong>?
          This will remove all associated member profile information.
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" disabled={deleteLoading} onClick={() => setShowDeleteConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" disabled={deleteLoading} onClick={handleDelete}>
            {deleteLoading ? <Spinner animation="border" size="sm" /> : 'Delete Permanently'}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Member Full Academic & Professional Details Modal */}
      <Modal
        show={Boolean(viewMember)}
        onHide={() => setViewMember(null)}
        centered
        size="lg"
      >
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
            <span>{viewMember?.name}</span>
            {viewMember?.memberId && (
              <Badge bg="light" text="dark" style={{ fontSize: '0.75rem' }}>
                {viewMember.memberId}
              </Badge>
            )}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <MemberProfileDetailsGrid
            member={viewMember}
            formattedJoiningDate={formatDate(viewMember?.joiningDate)}
          />
        </Modal.Body>
        <Modal.Footer>
          <Button
            className="btn-academic-outline"
            size="sm"
            onClick={() => {
              const m = viewMember;
              setViewMember(null);
              if (m) openEdit(m);
            }}
          >
            <FaEdit className="me-1" /> Edit Member
          </Button>
          <Button variant="outline-secondary" size="sm" onClick={() => setViewMember(null)}>
            Close
          </Button>
        </Modal.Footer>
      </Modal>

      <MemberModal
        show={showModal}
        onHide={() => setShowModal(false)}
        onSave={handleSave}
        initial={editMember ? {
          ...editMember,
          joiningDate: editMember.joiningDate?.toDate ? editMember.joiningDate.toDate().toISOString().split('T')[0] : (editMember.joiningDate || ''),
        } : null}
        loading={modalLoading}
        error={modalError}
      />
    </AdminShell>
  );
}
