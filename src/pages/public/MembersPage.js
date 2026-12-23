import React, { useState, useEffect } from 'react';
import {
  Row, Col, Form, InputGroup, Button, Alert
} from 'react-bootstrap';
import { Link } from 'react-router-dom';
import PortalOrPublicLayout from '../../components/PortalOrPublicLayout';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToDirectoryMembers } from '../../services/memberService';
import { FaGraduationCap, FaLayerGroup, FaCalendarAlt, FaBriefcase, FaSearch, FaUsers, FaUserPlus } from 'react-icons/fa';
import { formatDate } from '../../utils/formatters';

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
  const { isAuthenticated } = useAuth();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('all');
  const [selectedGroup, setSelectedGroup] = useState('all');

  useEffect(() => {
    const unsub = subscribeToDirectoryMembers((data, err) => {
      setMembers(Array.isArray(data) ? data : []);
      setLoadError(err || '');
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
    <PortalOrPublicLayout
      memberActiveKey="dir"
      adminActiveKey="members"
      headerTitle="Alumni Directory"
      headerSubtitle="Connect with enrolled alumni of Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School"
      headerActions={
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <span
            className="badge px-3 py-2 rounded-pill fw-semibold tabular-nums"
            style={{
              backgroundColor: 'var(--brand-navy)',
              color: '#FFFFFF',
              fontSize: '0.82rem',
            }}
          >
            {filtered.length} Alumni Member{filtered.length !== 1 ? 's' : ''}
          </span>
          {!isAuthenticated && (
            <Button
              as={Link}
              to="/member/register"
              size="sm"
              className="btn-heritage-maroon py-1 px-3 d-inline-flex align-items-center gap-1"
            >
              <FaUserPlus size={12} aria-hidden="true" /> Join Directory
            </Button>
          )}
        </div>
      }
    >
        {/* Filters Card */}
        <div className="surface-card p-3 p-sm-4 mb-4">
          <Row className="g-3 align-items-end">
            {/* Search Input */}
            <Col xs={12} md={6}>
              <Form.Label htmlFor="dir-search" className="fw-semibold small">Search Alumni</Form.Label>
              <InputGroup>
                <InputGroup.Text>
                  <FaSearch aria-hidden="true" />
                </InputGroup.Text>
                <Form.Control
                  id="dir-search"
                  placeholder="Search by name, ID, batch, or status…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </InputGroup>
            </Col>

            {/* Batch Filter */}
            <Col xs={12} sm={6} md={3}>
              <Form.Label htmlFor="dir-batch" className="fw-semibold small d-flex align-items-center gap-1">
                <FaGraduationCap style={{ color: 'var(--brand-maroon)' }} aria-hidden="true" /> Filter Batch
              </Form.Label>
              <Form.Select
                id="dir-batch"
                value={selectedBatch}
                onChange={(e) => setSelectedBatch(e.target.value)}
              >
                <option value="all">All Batches</option>
                {availableBatches.map((b) => (
                  <option key={b} value={b}>Batch {b}</option>
                ))}
              </Form.Select>
            </Col>

            {/* School Group Filter */}
            <Col xs={12} sm={6} md={3}>
              <Form.Label htmlFor="dir-group" className="fw-semibold small d-flex align-items-center gap-1">
                <FaLayerGroup style={{ color: 'var(--brand-navy)' }} aria-hidden="true" /> School Group
              </Form.Label>
              <Form.Select
                id="dir-group"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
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
          <LoadingSpinner variant="inline" message="Loading alumni directory…" />
        ) : loadError ? (
          <Alert variant="warning" className="d-flex align-items-center justify-content-between gap-2 small">
            <span>{loadError}</span>
            {!isAuthenticated && (
              <Button as={Link} to="/member/login" size="sm" variant="outline-dark" className="flex-shrink-0">
                Sign In
              </Button>
            )}
          </Alert>
        ) : filtered.length === 0 ? (
          <div className="surface-card">
            <EmptyState
              icon={<FaUsers size={24} />}
              title="No Alumni Found"
              description="No members match your current search or filter criteria."
            />
          </div>
        ) : (
          <Row className="g-3 g-md-4">
            {filtered.map((member) => (
              <Col xs={12} sm={6} lg={4} key={member.id}>
                <div className="surface-card h-100 p-3 p-sm-4 d-flex flex-column justify-content-between">
                  <div>
                    {/* Header Row: Photo + Name + ID */}
                    <div className="d-flex align-items-center gap-3 mb-3">
                      {member.photoURL ? (
                        <img
                          src={member.photoURL}
                          alt={member.name}
                          width="52"
                          height="52"
                          loading="lazy"
                          className="rounded-circle flex-shrink-0"
                          style={{
                            width: 52,
                            height: 52,
                            objectFit: 'cover',
                            border: '2px solid var(--brand-gold)'
                          }}
                        />
                      ) : (
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center fw-bold flex-shrink-0"
                          style={{
                            width: 52,
                            height: 52,
                            backgroundColor: 'var(--brand-navy)',
                            color: '#FFFFFF',
                            fontSize: '1rem',
                            border: '2px solid var(--brand-gold)'
                          }}
                        >
                          {getInitials(member.name)}
                        </div>
                      )}

                      <div className="overflow-hidden min-w-0">
                        <h5 className="fw-bold mb-1 text-truncate" style={{ fontSize: '1rem', color: 'var(--brand-navy)' }}>
                          {member.name}
                        </h5>
                        <span
                          className="badge tabular-nums px-2 py-1"
                          style={{
                            backgroundColor: 'var(--brand-ivory)',
                            color: 'var(--brand-maroon)',
                            border: '1px solid var(--border-stone)',
                            fontSize: '0.72rem',
                          }}
                        >
                          {member.memberId}
                        </span>
                      </div>
                    </div>

                    {/* Academic Badges */}
                    <div className="d-flex flex-wrap gap-2 mb-3">
                      {member.batch && (
                        <span
                          className="badge px-2 py-1"
                          style={{
                            backgroundColor: 'var(--brand-gold-soft)',
                            color: 'var(--brand-navy)',
                            border: '1px solid var(--border-gold)',
                            fontSize: '0.75rem'
                          }}
                        >
                          <FaGraduationCap className="me-1" aria-hidden="true" />
                          Batch {member.batch}
                        </span>
                      )}

                      {member.group && (
                        <span
                          className="badge px-2 py-1"
                          style={{
                            backgroundColor: '#E7EEF6',
                            color: 'var(--brand-navy)',
                            border: '1px solid rgba(23, 43, 70, 0.2)',
                            fontSize: '0.75rem'
                          }}
                        >
                          <FaLayerGroup className="me-1" aria-hidden="true" />
                          {member.group}
                        </span>
                      )}
                    </div>

                    {/* Occupation / Notes */}
                    {member.notes && (
                      <div className="mb-3 small d-flex align-items-start gap-2" style={{ color: 'var(--text-secondary)' }}>
                        <FaBriefcase className="flex-shrink-0 text-muted mt-1" size={13} aria-hidden="true" />
                        <span style={{ lineHeight: 1.45 }}>{member.notes}</span>
                      </div>
                    )}
                  </div>

                  {/* Footer Meta */}
                  <div className="pt-3 border-top d-flex justify-content-between align-items-center flex-wrap gap-2 text-muted" style={{ fontSize: '0.76rem', borderColor: 'var(--border-subtle)' }}>
                    <div className="d-flex align-items-center gap-1">
                      <FaCalendarAlt size={12} aria-hidden="true" />
                      <span>
                        Enrolled: {formatDate(member.joiningDate, 'Member')}
                      </span>
                    </div>
                    <span className="badge-paid" style={{ fontSize: '0.72rem', padding: '3px 9px' }}>
                      Active Alumnus
                    </span>
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        )}
    </PortalOrPublicLayout>
  );
}
