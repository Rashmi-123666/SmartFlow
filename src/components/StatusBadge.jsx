import React from 'react';

const STYLE_MAP = {
  // Customer statuses
  Active: 'bg-success-container text-on-success-container',
  Onboarding: 'bg-info-container text-on-info-container',
  Inactive: 'bg-surface-container-high text-on-surface-variant',
  // Lead statuses
  New: 'bg-info-container text-on-info-container',
  Contacted: 'bg-surface-variant text-primary',
  Interested: 'bg-warning-container text-on-warning-container',
  Converted: 'bg-success-container text-on-success-container',
  Lost: 'bg-error-container text-on-error-container',
  // Deal stages
  Qualified: 'bg-warning-container text-on-warning-container',
  'Proposal Sent': 'bg-warning-container text-on-warning-container',
  Won: 'bg-success-container text-on-success-container',
  // Follow-up categories
  overdue: 'bg-error-container text-on-error-container',
  today: 'bg-warning-container text-on-warning-container',
  upcoming: 'bg-info-container text-on-info-container',
  completed: 'bg-success-container text-on-success-container',
};

const LABEL_MAP = {
  overdue: 'Overdue',
  today: 'Today',
  upcoming: 'Upcoming',
  completed: 'Completed',
};

export function StatusBadge({ status, label }) {
  const classes = STYLE_MAP[status] || 'bg-surface-container text-on-surface-variant';
  const text = label || LABEL_MAP[status] || status;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${classes}`}
    >
      {text}
    </span>
  );
}
