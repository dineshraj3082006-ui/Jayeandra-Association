import React, { useState, useEffect } from 'react';
import {
  Container, Row, Col, Form, InputGroup,
  Badge, Spinner
} from 'react-bootstrap';
import PublicNavbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { subscribeToDirectoryMembers } from '../../services/memberService';
import { FaGraduationCap, FaLayerGroup, FaCalendarAlt, FaBriefcase, FaSearch, FaUsers } from 'react-icons/fa';

function getInitials(name) {
  if (!name) return 'AL';
  return name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

const SCHOOL_GROUPS = [
  'Computer Science',
  'Commerce',
  'Bio Maths',
  'Pure Science'
];

export default function MembersPage() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('all');
  const [selectedGroup, setSelectedGroup] = useState('all');

  useEffect(() => {
    const unsub = subscribeToDirectoryMembers((data) => {
      setMembers(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  // Extract distinct batches for filter dropdown
  const availableBatches = Array.from(
    new Set(members.map((m) => m.batch).filter(Boolean))
  ).sort().reverse();

  // Filter members (active, search, batch, group)
  const filtered = members
    .filter((m) => m.isActive)
    .filter((m) => {
      if (selectedBatch !== 'all' && m.batch !== selectedBatch) return false;
      if (selectedGroup !== 'all' && m.group !== selectedGroup) return false;

      const q = search.toLowerCase();
      if (!q) return true;
      return (
        m.name?.toLowerCase().includes(q) ||
        m.memberId?.toLowerCase().includes(q) ||
        m.currentStatus?.toLowerCase().includes(q) ||
        m.notes?.toLowerCase().includes(q) ||
        m.batch?.toLowerCase().includes(q) ||
        m.group?.toLowerCase().includes(q)
      );
    });

  return (
    <div style={{ backgroundColor: 'var(--bg-deep)', minHeight: '100vh', color: 'var(--text-primary)', overflowX: 'hidden' }}>
      <PublicNavbar />

      {/* Header Banner */}
      <div style={{ background: '#0a0f1c', borderBottom: '1px solid var(--border-navy)', padding: '28px 0 22px' }}>
        <Container>
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-3">
            <div>
              <h1 className="fw-bold text-white mb-1 d-flex align-items-center gap-2" style={{ fontSize: 'clamp(1.35rem, 3.5vw, 1.85rem)' }}>
                <FaUsers className="text-warning flex-shrink-0" />
                <span>Alumni Directory</span>
              </h1>
              <p className="mb-0 small" style={{ color: '#94a3b8' }}>
                Browse all enrolled alumni of Sri Jayeandra Saraswathy Vidyaalayaa
              </p>
            </div>
            <div>
              <Badge
                className="px-3 py-2 rounded-pill fw-bold"
                style={{
                  background: 'rgba(223, 183, 76, 0.15)',
                  color: '#dfb74c',
                  border: '1px solid rgba(223, 183, 76, 0.4)',
                  fontSize: '0.85rem'
                }}
              >
                {filtered.length} Alumni Member{filtered.length !== 1 ? 's' : ''}
              </Badge>
            </div>
          </div>
        </Container>
      </div>

      <Container className="py-4">
        {/* Filters Card */}
        <div className="dark-card p-3 p-sm-4 mb-4">
          <Row className="g-3 align-items-end">
            {/* Search Input */}
            <Col xs={12} md={6}>
              <Form.Label className="fw-semibold small text-white">Search Alumni</Form.Label>
              <InputGroup>
                <InputGroup.Text style={{ background: '#090d16', borderColor: '#1f293d', color: '#dfb74c' }}>
                  <FaSearch />
                </InputGroup.Text>
                <Form.Control
                  placeholder="Search by Name, Member ID, Batch, or Occupation..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
                />
              </InputGroup>
            </Col>

            {/* Batch Filter */}
            <Col xs={12} sm={6} md={3}>
              <Form.Label className="fw-semibold small text-white d-flex align-items-center gap-1">
                <FaGraduationCap style={{ color: '#dfb74c' }} /> Filter Batch
              </Form.Label>
              <Form.Select
                value={selectedBatch}
                onChange={(e) => setSelectedBatch(e.target.value)}
                style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                <option value="all">All Batches</option>
                {availableBatches.map((b) => (
                  <option key={b} value={b}>Batch {b}</option>
                ))}
              </Form.Select>
            </Col>

            {/* School Group Filter */}
            <Col xs={12} sm={6} md={3}>
              <Form.Label className="fw-semibold small text-white d-flex align-items-center gap-1">
                <FaLayerGroup style={{ color: '#dfb74c' }} /> School Group
              </Form.Label>
              <Form.Select
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                <option value="all">All Groups</option>
                {SCHOOL_GROUPS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </Form.Select>
            </Col>
          </Row>
        </div>

        {/* Member Directory Grid */}
        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="warning" />
            <p className="mt-3 text-muted">Loading alumni directory...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="ui-empty-state dark-card p-4 p-sm-5">
            <FaUsers size={36} className="text-warning opacity-75" />
            <h5 className="mt-3 text-white fw-bold">No Alumni Found</h5>
            <p className="text-muted small mb-0">No members match your current search or filter criteria.</p>
          </div>
        ) : (
          <Row className="g-3 g-md-4">
            {filtered.map((member) => (
              <Col xs={12} sm={6} lg={4} key={member.id}>
                <div
                  className="dark-card h-100 p-3 p-sm-4 d-flex flex-column justify-content-between position-relative overflow-hidden transition-all shadow-sm"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '14px',
                    background: 'linear-gradient(145deg, #0d121f 0%, #080b13 100%)'
                  }}
                >
                  <div>
                    {/* Header Row: Photo + Name + ID */}
                    <div className="d-flex align-items-center gap-3 mb-3">
                      {member.photoURL ? (
                        <img
                          src={member.photoURL}
                          alt={member.name}
                          className="rounded-circle shadow-sm flex-shrink-0"
                          style={{
                            width: 52,
                            height: 52,
                            objectFit: 'cover',
                            border: '2px solid rgba(197, 155, 39, 0.75)'
                          }}
                        />
                      ) : (
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center fw-bold shadow-sm flex-shrink-0"
                          style={{
                            width: 52,
                            height: 52,
                            background: 'linear-gradient(135deg, #dfb74c, #c59b27)',
                            color: '#07090e',
                            fontSize: '1.05rem',
                            border: '2px solid #dfb74c'
                          }}
                        >
                          {getInitials(member.name)}
                        </div>
                      )}

                      <div className="overflow-hidden">
                        <h5 className="fw-bold text-white mb-1 text-truncate" style={{ fontSize: '1rem' }}>
                          {member.name}
                        </h5>
                        <div
                          className="badge px-2 py-1"
                          style={{
                            background: '#07090e',
                            color: '#dfb74c',
                            border: '1px solid rgba(197, 155, 39, 0.4)',
                            fontSize: '0.72rem',
                            letterSpacing: '0.04em'
                          }}
                        >
                          {member.memberId}
                        </div>
                      </div>
                    </div>

                    {/* Academic Badges */}
                    <div className="d-flex flex-wrap gap-2 mb-3">
                      {member.batch && (
                        <span
                          className="badge px-2 py-1"
                          style={{
                            background: 'rgba(223, 183, 76, 0.1)',
                            color: '#dfb74c',
                            border: '1px solid rgba(223, 183, 76, 0.3)',
                            fontSize: '0.75rem'
                          }}
                        >
                          <FaGraduationCap className="me-1" />
                          Batch {member.batch}
                        </span>
                      )}

                      {member.group && (
                        <span
                          className="badge px-2 py-1"
                          style={{
                            background: 'rgba(56, 189, 248, 0.1)',
                            color: '#38bdf8',
                            border: '1px solid rgba(56, 189, 248, 0.25)',
                            fontSize: '0.75rem'
                          }}
                        >
                          <FaLayerGroup className="me-1" />
                          {member.group}
                        </span>
                      )}
                    </div>

                    {/* Occupation / Notes */}
                    {member.notes && (
                      <div className="mb-3 small d-flex align-items-start gap-2" style={{ color: '#cbd5e1' }}>
                        <FaBriefcase className="flex-shrink-0 text-muted mt-1" size={13} />
                        <span style={{ lineHeight: 1.4 }}>{member.notes}</span>
                      </div>
                    )}
                  </div>

                  {/* Footer Meta */}
                  <div className="pt-3 border-top border-secondary border-opacity-25 d-flex justify-content-between align-items-center flex-wrap gap-2 text-muted" style={{ fontSize: '0.75rem' }}>
                    <div className="d-flex align-items-center gap-1">
                      <FaCalendarAlt size={12} />
                      <span>
                        Enrolled:{' '}
                        {member.joiningDate
                          ? new Date(member.joiningDate).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
                          : 'Member'}
                      </span>
                    </div>
                    <span className="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25 px-2 py-1">
                      Active Alumnus
                    </span>
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        )}
      </Container>

      <Footer />
    </div>
  );
}
