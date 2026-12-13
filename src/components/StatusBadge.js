import React from 'react';

/**
 * Consistent status pill aligned with the heritage palette.
 */
export default function StatusBadge({ variant = 'pending', icon = null, children, className = '' }) {
  const variantClass =
    variant === 'paid'
      ? 'badge-paid'
      : variant === 'partial'
        ? 'badge-partial'
        : variant === 'unpaid'
          ? 'badge-unpaid'
          : 'badge-pending';

  return (
    <span className={`${variantClass} ${className}`.trim()}>
      {icon && <span aria-hidden="true" className="d-inline-flex align-items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
