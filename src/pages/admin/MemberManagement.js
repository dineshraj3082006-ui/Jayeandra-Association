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
import { FaPlus, FaEdit, FaUserSlash, FaUserCheck, FaTrash, FaSearch } from 'react-icons/fa';

const EMPTY_FORM = {
  name: '', phone: '', email: '', batch: '23-24', group: 'Computer Science', joiningDate: new Date().toISOString().split('T')[0], notes: '', photoURL: ''
};

function MemberModal({ show, onHide, onSave, initial, loading, error }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);

  useEffect(() => {
    setForm(initial || EMPTY_FORM);
  }, [initial, show]);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    onSave(form);
  }

  return (
    <Modal show={show} onHide={onHide} centered size="md" contentClassName="dark-card text-white border" style={{ borderColor: '#1f293d' }}>
      <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
        <Modal.Title className="fw-bold fs-5 text-white">
          {initial ? '✏️ Edit Member' : '➕ Add New Member'}
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body style={{ background: '#111827' }}>
          {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}
          <Row className="g-3">
            <Col xs={12}>
              <Form.Label className="fw-semibold small text-white">Full Name *</Form.Label>
              <Form.Control
                required
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small text-white">Phone *</Form.Label>
              <Form.Control
                required
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="9944759759"
                maxLength={15}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small text-white">Email</Form.Label>
              <Form.Control
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="ramesh@example.com"
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small text-white">Batch (e.g. 23-24)</Form.Label>
              <Form.Control
                value={form.batch || ''}
                onChange={(e) => set('batch', e.target.value)}
                placeholder="23-24"
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small text-white">School Group</Form.Label>
              <Form.Select
                value={form.group || ''}
                onChange={(e) => set('group', e.target.value)}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                <option value="">-- Select Group --</option>
                <option value="Computer Science">Computer Science</option>
                <option value="Commerce">Commerce</option>
                <option value="Bio Maths">Bio Maths</option>
                <option value="Pure Science">Pure Science</option>
              </Form.Select>
            </Col>
            <Col xs={12} sm={6}>
              <Form.Label className="fw-semibold small text-white">Joining Date</Form.Label>
              <Form.Control
                type="date"
                value={form.joiningDate}
                onChange={(e) => set('joiningDate', e.target.value)}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
            <Col xs={12}>
              <Form.Label className="fw-semibold small text-white">Notes / Occupation</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                placeholder="Batch 2018, Science group, Software Engineer, etc."
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </Col>
          </Row>
        </Modal.Body>
        <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Button variant="outline-secondary" size="sm" onClick={onHide} className="rounded-3">
            Cancel
          </Button>
          <Button
            type="submit"
            className="hero-btn-primary py-2 px-4 rounded-3"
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

  const [showModal, setShowModal] = useState(false);
  const [editMember, setEditMember] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  const [deletingMember, setDeletingMember] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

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
    setActionMsg(msg);
    setTimeout(() => setActionMsg(''), 4000);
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

  async function handleDeactivate(member) {
    if (!window.confirm(`Deactivate ${member.name}?`)) return;
    try {
      await deactivateMember(member.id);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, isActive: false } : m)));
      await refreshMembersList();
      showSuccess(`${member.name} deactivated.`);
    } catch (err) {
      alert('Error: ' + err.message);
    }
  }

  async function handleReactivate(member) {
    try {
      await reactivateMember(member.id);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, isActive: true } : m)));
      await refreshMembersList();
      showSuccess(`${member.name} reactivated.`);
    } catch (err) {
      alert('Error: ' + err.message);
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
      alert('Error deleting member: ' + err.message);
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
    .filter((m) => {
      const q = search.toLowerCase();
      return (
        !q ||
        m.name?.toLowerCase().includes(q) ||
        m.memberId?.toLowerCase().includes(q) ||
        m.email?.toLowerCase().includes(q) ||
        m.batch?.toLowerCase().includes(q) ||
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
          className="hero-btn-primary d-inline-flex align-items-center gap-2 rounded-pill px-4 py-2 btn-sm"
          style={{ minHeight: 38 }}
          onClick={() => { setEditMember(null); setShowModal(true); setModalError(''); }}
        >
          <FaPlus /> Add New Member
        </Button>
      }
    >
      {actionMsg && (
        <Alert variant="success" className="mb-3 py-2" dismissible onClose={() => setActionMsg('')}>
          ✅ {actionMsg}
        </Alert>
      )}

      {/* ── Filter Bar ── */}
      <div className="dark-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={6}>
            <Form.Label className="fw-semibold small text-white">Search Members</Form.Label>
            <InputGroup>
              <InputGroup.Text style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f59e0b' }}>
                <FaSearch />
              </InputGroup.Text>
              <Form.Control
                placeholder="Name, Member ID, batch, email or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </InputGroup>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="fw-semibold small text-white">School Group</Form.Label>
            <Form.Select
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
            >
              <option value="all">All Groups</option>
              <option value="Computer Science">Computer Science</option>
              <option value="Commerce">Commerce</option>
              <option value="Bio Maths">Bio Maths</option>
              <option value="Pure Science">Pure Science</option>
            </Form.Select>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="fw-semibold small text-white">Filter Status</Form.Label>
            <Form.Select
              value={filterActive}
              onChange={(e) => setFilterActive(e.target.value)}
              style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
            >
              <option value="all">All Members ({members.length})</option>
              <option value="active">Active Only ({members.filter(m => m.isActive).length})</option>
              <option value="inactive">Inactive Only ({members.filter(m => !m.isActive).length})</option>
            </Form.Select>
          </Col>
        </Row>
      </div>

      {/* ── Table ── */}
      <div className="dark-card overflow-hidden">
        <div className="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2" style={{ borderColor: '#1f293d !important', background: '#0e1422' }}>
          <span className="fw-bold text-white small">Alumni Members Roster</span>
          <small style={{ color: '#94a3b8' }}>{filtered.length} member{filtered.length !== 1 ? 's' : ''}</small>
        </div>

        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="warning" />
          </div>
        ) : (
          <div className="table-responsive">
            <Table hover className="table-dark-custom mb-0">
              <thead>
                <tr>
                  <th>Member ID</th>
                  <th style={{ minWidth: 160 }}>Name</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th>Joined</th>
                  <th className="text-center">Status</th>
                  <th className="text-center" style={{ minWidth: 130 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-5 text-muted">No members found</td>
                  </tr>
                ) : (
                  filtered.map((member) => (
                    <tr key={member.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <code style={{ color: '#f59e0b', background: '#1c2638', padding: '3px 8px', borderRadius: 6, fontSize: '0.82rem' }}>
                          {member.memberId}
                        </code>
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {member.photoURL ? (
                            <img
                              src={member.photoURL}
                              alt={member.name}
                              className="rounded-circle flex-shrink-0"
                              style={{ width: 34, height: 34, objectFit: 'cover', border: '1px solid #dfb74c' }}
                            />
                          ) : null}
                          <div className="text-truncate">
                            <div className="fw-semibold text-white">{member.name}</div>
                            {member.batch && (
                              <span className="badge px-2 py-0" style={{ background: 'rgba(223, 183, 76, 0.15)', color: '#dfb74c', fontSize: '0.72rem' }}>
                                Batch {member.batch}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{member.phone || '—'}</td>
                      <td className="small" style={{ color: '#94a3b8' }}>{member.email || '—'}</td>
                      <td className="small" style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>
                        {member.joiningDate?.toDate
                          ? member.joiningDate.toDate().toLocaleDateString('en-IN')
                          : '—'}
                      </td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        <Badge bg={member.isActive ? 'success' : 'secondary'} pill style={{ fontSize: '0.75rem' }}>
                          {member.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        <div className="d-flex justify-content-center gap-1 gap-sm-2">
                          <Button
                            variant="outline-warning"
                            size="sm"
                            title="Edit Member"
                            onClick={() => openEdit(member)}
                            style={{ padding: '4px 8px' }}
                          >
                            <FaEdit />
                          </Button>
                          {member.isActive ? (
                            <Button
                              variant="outline-secondary"
                              size="sm"
                              title="Deactivate"
                              onClick={() => handleDeactivate(member)}
                              style={{ padding: '4px 8px' }}
                            >
                              <FaUserSlash />
                            </Button>
                          ) : (
                            <Button
                              variant="outline-success"
                              size="sm"
                              title="Reactivate"
                              onClick={() => handleReactivate(member)}
                              style={{ padding: '4px 8px' }}
                            >
                              <FaUserCheck />
                            </Button>
                          )}
                          <Button
                            variant="outline-danger"
                            size="sm"
                            title="Delete permanently"
                            onClick={() => { setDeletingMember(member); setShowDeleteConfirm(true); }}
                            style={{ padding: '4px 8px' }}
                          >
                            <FaTrash />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        )}
      </div>

        {/* Delete Confirm Modal */}
        <Modal show={showDeleteConfirm} onHide={() => setShowDeleteConfirm(false)} centered contentClassName="dark-card text-white border" style={{ borderColor: '#1f293d' }}>
          <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
            <Modal.Title className="text-danger fw-bold fs-5">⚠️ Confirm Delete</Modal.Title>
          </Modal.Header>
          <Modal.Body style={{ background: '#111827' }}>
            Are you sure you want to permanently delete <strong>{deletingMember?.name}</strong>?
            This will remove all associated member profile information.
          </Modal.Body>
          <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
            <Button variant="outline-secondary" size="sm" disabled={deleteLoading} onClick={() => setShowDeleteConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" disabled={deleteLoading} onClick={handleDelete}>
              {deleteLoading ? <Spinner animation="border" size="sm" /> : 'Delete Permanently'}
            </Button>
          </Modal.Footer>
        </Modal>

      <MemberModal
        show={showModal}
        onHide={() => setShowModal(false)}
        onSave={handleSave}
        initial={editMember ? {
          name: editMember.name || '',
          phone: editMember.phone || '',
          email: editMember.email || '',
          batch: editMember.batch || '',
          group: editMember.group || '',
          joiningDate: editMember.joiningDate?.toDate ? editMember.joiningDate.toDate().toISOString().split('T')[0] : (editMember.joiningDate || ''),
          notes: editMember.notes || '',
          photoURL: editMember.photoURL || ''
        } : null}
        loading={modalLoading}
        error={modalError}
      />
    </AdminShell>
  );
}
