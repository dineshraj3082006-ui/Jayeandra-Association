import React from 'react';
import { Row, Col, Form } from 'react-bootstrap';
import {
  CURRENT_STATUS_OPTIONS,
  STATUS_FIELD_CONFIG,
} from '../services/profileSchema';
import { FaBriefcase } from 'react-icons/fa';

const darkInputStyle = {
  background: '#07090e',
  borderColor: '#1f293d',
  color: '#f8fafc',
};

/**
 * Reusable Current Professional Status selector + conditional status-specific inputs.
 * Used in Member Registration, Member Profile Edit, and Admin Member Modal.
 */
export default function ProfessionalStatusFields({
  form,
  onFieldChange,
  fieldErrors = {},
  idPrefix = 'prof',
  compact = false,
}) {
  const activeFields = STATUS_FIELD_CONFIG[form.currentStatus] || [];

  function handleStatusSelect(e) {
    const nextStatus = e.target.value;
    onFieldChange('currentStatus', nextStatus);
  }

  return (
    <div>
      <Form.Group className="mb-3" controlId={`${idPrefix}-currentStatus`}>
        <Form.Label className="fw-semibold small text-white d-flex align-items-center gap-2">
          <FaBriefcase style={{ color: '#dfb74c' }} />
          <span>What is your current status?</span>
          <span className="text-danger" aria-hidden="true">*</span>
          <span className="visually-hidden">(required)</span>
        </Form.Label>
        <Form.Select
          name="currentStatus"
          value={form.currentStatus || ''}
          onChange={handleStatusSelect}
          isInvalid={Boolean(fieldErrors.currentStatus)}
          style={darkInputStyle}
          aria-required="true"
        >
          <option value="">-- Select Current Professional Status --</option>
          {CURRENT_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </Form.Select>
        {fieldErrors.currentStatus && (
          <Form.Control.Feedback type="invalid" className="d-block">
            {fieldErrors.currentStatus}
          </Form.Control.Feedback>
        )}
      </Form.Group>

      {form.currentStatus && activeFields.length > 0 && (
        <div
          className={compact ? 'p-3 rounded-3' : 'p-3 p-sm-4 rounded-3'}
          style={{
            background: 'rgba(197, 155, 39, 0.05)',
            border: '1px solid rgba(197, 155, 39, 0.25)',
          }}
        >
          <div className="small fw-bold mb-3" style={{ color: '#dfb74c', letterSpacing: '0.03em' }}>
            {form.currentStatus} Details
          </div>
          <Row className="g-3">
            {activeFields.map((field) => {
              const colSpan =
                field.type === 'textarea' ||
                (activeFields.length % 2 === 1 && field === activeFields[0])
                  ? 12
                  : 6;
              const value = form[field.name] || '';
              const errorText = fieldErrors[field.name] || '';

              return (
                <Col xs={12} sm={colSpan} key={field.name}>
                  <Form.Group controlId={`${idPrefix}-${field.name}`}>
                    <Form.Label className="fw-semibold small text-white d-flex align-items-center justify-content-between gap-2">
                      <span>
                        {field.label}
                        {field.required ? (
                          <span className="text-danger ms-1" aria-hidden="true">*</span>
                        ) : null}
                      </span>
                      {!field.required && (
                        <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                          Optional
                        </span>
                      )}
                    </Form.Label>

                    {field.type === 'select' ? (
                      <Form.Select
                        name={field.name}
                        value={value}
                        onChange={(e) => onFieldChange(field.name, e.target.value)}
                        isInvalid={Boolean(errorText)}
                        style={darkInputStyle}
                        aria-required={field.required ? 'true' : 'false'}
                      >
                        <option value="">-- {field.placeholder || 'Select'} --</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </Form.Select>
                    ) : field.type === 'textarea' ? (
                      <Form.Control
                        as="textarea"
                        rows={2}
                        name={field.name}
                        placeholder={field.placeholder}
                        value={value}
                        onChange={(e) => onFieldChange(field.name, e.target.value)}
                        isInvalid={Boolean(errorText)}
                        style={darkInputStyle}
                        aria-required={field.required ? 'true' : 'false'}
                      />
                    ) : (
                      <Form.Control
                        type={field.type === 'url' ? 'url' : 'text'}
                        inputMode={field.type === 'year' ? 'numeric' : undefined}
                        maxLength={field.type === 'year' ? 4 : undefined}
                        name={field.name}
                        placeholder={field.placeholder}
                        value={value}
                        onChange={(e) => onFieldChange(field.name, e.target.value)}
                        isInvalid={Boolean(errorText)}
                        style={darkInputStyle}
                        aria-required={field.required ? 'true' : 'false'}
                      />
                    )}

                    {errorText && (
                      <Form.Control.Feedback type="invalid" className="d-block">
                        {errorText}
                      </Form.Control.Feedback>
                    )}
                  </Form.Group>
                </Col>
              );
            })}
          </Row>
        </div>
      )}
    </div>
  );
}
