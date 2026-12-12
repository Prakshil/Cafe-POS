import { motion } from 'framer-motion';
import type { HTMLMotionProps } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import React from 'react';

interface ButtonProps extends Omit<HTMLMotionProps<"button">, "className" | "children"> {
  variant?: 'primary' | 'danger' | 'ghost' | 'outline' | 'mint' | 'yellow';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

const variantClasses = {
  primary: 'bg-brand text-brand-fg border border-transparent hover:bg-brand-hover',
  danger: 'bg-danger-strong text-white border border-transparent hover:brightness-110',
  ghost: 'bg-transparent text-ink-secondary border border-transparent hover:bg-surface-3 hover:text-ink-primary',
  outline: 'bg-transparent border border-edge text-ink-primary hover:border-brand hover:text-brand',
  mint: 'bg-success text-[#062018] border border-transparent hover:brightness-105',
  yellow: 'bg-warning text-[#241A02] border border-transparent hover:brightness-105',
};

const sizeClasses = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-md gap-1.5',
  md: 'min-h-[44px] px-4 py-2.5 text-sm rounded-lg gap-2',
  lg: 'min-h-[48px] px-5 py-3 text-base rounded-lg gap-2.5',
};

export function Button({ variant = 'primary', size = 'md', loading, disabled, icon, children, className = '', ...props }: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <motion.button
      whileTap={!isDisabled ? { scale: 0.98 } : undefined}
      className={`inline-flex items-center justify-center font-semibold leading-none whitespace-nowrap
        transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2
        focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0
        ${variantClasses[variant]} ${sizeClasses[size]}
        ${isDisabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer'}
        ${className}`}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </motion.button>
  );
}
