import React from 'react';
import { Row, Col, Badge } from 'react-bootstrap';
import { STATUS_FIELD_CONFIG } from '../services/profileSchema';

function InfoTile({ label, value, highlight = false, isLink = false }) {
  const display = value && String(value).trim() ? String(value).trim() : '—';
  return (
    <Col xs={12} sm={6} md={4}>
      <div
        className="p-3 rounded-3 h-100"
        style={{ background: '#080c15', border: '1px solid var(--border-navy, #1f293d)' }}
      >
        <div className="text-muted small mb-1">{label}</div>
        {isLink && display !== '—' ? (
          <a
            href={display}
            target="_blank"
            rel="noopener noreferrer"
            className="fw-semibold text-info text-break text-decoration-none"
          >
            {display}
          </a>
        ) : (
          <div
            className={`fw-semibold text-break ${highlight ? '' : 'text-white'}`}
            style={highlight ? { color: '#dfb74c' } : undefined}
          >
            {display}
          </div>
        )}
      </div>
    </Col>
  );
}

/**
 * Shared Personal + Academic + Current Professional details layout
 * used in both Member Profile view and Admin Member Details modal.
 */
export default function MemberProfileDetailsGrid({ member, formattedJoiningDate }) {
  if (!member) return null;

  const statusFields = STATUS_FIELD_CONFIG[member.currentStatus] || [];
  const dobDisplay = member.dateOfBirth
    ? new Date(member.dateOfBirth).toLocaleDateString('en-IN')
    : '—';

  return (
    <div className="d-flex flex-column gap-4">
      {/* Personal Information */}
      <div>
        <div className="small fw-bold text-uppercase mb-2" style={{ color: '#dfb74c', letterSpacing: '0.06em' }}>
          Personal Information
        </div>
        <Row className="g-3">
          <InfoTile label="Full Name" value={member.name} />
          <InfoTile label="Membership ID" value={member.memberId} highlight />
          <InfoTile label="Enrollment Date" value={formattedJoiningDate || member.joiningDate} />
          <InfoTile label="Registered Email" value={member.email} />
          <InfoTile label="Phone Number" value={member.phone} />
          <InfoTile label="Date of Birth" value={dobDisplay} />
        </Row>
      </div>

      {/* Academic Information */}
      <div>
        <div className="small fw-bold text-uppercase mb-2" style={{ color: '#dfb74c', letterSpacing: '0.06em' }}>
          Academic Information
        </div>
        <Row className="g-3">
          <InfoTile label="School Batch" value={member.batch} />
          <InfoTile label="School Group" value={member.group} />
          <InfoTile label="College / Institution" value={member.institutionName} />
          <InfoTile label="Degree / Course" value={member.degree} />
          <InfoTile label="Department" value={member.department} />
          <InfoTile label="Graduation Year" value={member.expectedGraduationYear} />
          {member.registerNumber && <InfoTile label="Register Number" value={member.registerNumber} />}
          {member.collegeLocation && <InfoTile label="College Location" value={member.collegeLocation} />}
        </Row>
      </div>

      {/* Current Professional Information */}
      <div>
        <div className="d-flex align-items-center gap-2 mb-2">
          <span className="small fw-bold text-uppercase" style={{ color: '#dfb74c', letterSpacing: '0.06em' }}>
            Current Professional Information
          </span>
          <Badge
            bg="warning"
            text="dark"
            className="fw-semibold"
            style={{ fontSize: '0.74rem' }}
          >
            {member.currentStatus || 'Not specified'}
          </Badge>
        </div>

        {statusFields.length > 0 ? (
          <Row className="g-3">
            {statusFields.map((field) => (
              <InfoTile
                key={field.name}
                label={field.label}
                value={member[field.name]}
                isLink={field.type === 'url'}
              />
            ))}
          </Row>
        ) : (
          <div
            className="p-3 rounded-3 small text-muted"
            style={{ background: '#080c15', border: '1px solid var(--border-navy, #1f293d)' }}
          >
            No professional status recorded yet.
          </div>
        )}

        {member.notes && (
          <div
            className="p-3 rounded-3 mt-3"
            style={{ background: '#080c15', border: '1px solid var(--border-navy, #1f293d)' }}
          >
            <div className="text-muted small mb-1">Remarks / Notes</div>
            <div className="text-white small">{member.notes}</div>
          </div>
        )}
      </div>
    </div>
  );
}
