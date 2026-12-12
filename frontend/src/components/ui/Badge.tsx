import React from 'react';

type BadgeVariant = 'success' | 'danger' | 'warning' | 'neutral' | 'info' | 'pink';

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  success: 'bg-success-pale text-success border border-success/30',
  danger: 'bg-danger-pale text-danger border border-danger/30',
  warning: 'bg-warning-pale text-warning border border-warning/30',
  neutral: 'bg-surface-3 text-ink-secondary border border-edge',
  info: 'bg-info-pale text-info border border-info/30',
  pink: 'bg-brand-pale text-brand border border-brand/30',
};

const dotColors: Record<BadgeVariant, string> = {
  success: 'bg-success',
  danger: 'bg-danger',
  warning: 'bg-warning',
  neutral: 'bg-ink-muted',
  info: 'bg-info',
  pink: 'bg-brand',
};

export function Badge({ variant = 'neutral', children, className = '', dot = false }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium leading-5 whitespace-nowrap
        ${variantClasses[variant]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${dotColors[variant]}`} aria-hidden="true" />}
      {children}
    </span>
  );
}
