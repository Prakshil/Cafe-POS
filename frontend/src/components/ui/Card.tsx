import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
  accent?: 'pink' | 'mint' | 'yellow' | 'none';
}

const accentBorder = {
  pink: 'border-t-[3px] border-t-brand',
  mint: 'border-t-[3px] border-t-success',
  yellow: 'border-t-[3px] border-t-warning',
  none: '',
};

export function Card({ children, className = '', hover = false, onClick, accent = 'none' }: CardProps) {
  const interactive = Boolean(onClick);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <div
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      className={`bg-surface-2 border border-edge rounded-xl shadow-soft
        ${accentBorder[accent]}
        ${hover ? 'transition-colors duration-150 hover:border-surface-4 hover:shadow-soft-lg' : ''}
        ${interactive ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0 outline-none' : ''}
        ${className}`}
    >
      {children}
    </div>
  );
}
