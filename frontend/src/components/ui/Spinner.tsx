import { Loader2 } from 'lucide-react';

export function Spinner({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizeClasses = { sm: 'w-4 h-4', md: 'w-8 h-8', lg: 'w-12 h-12' };
  return <Loader2 className={`${sizeClasses[size]} animate-spin text-brand`} aria-hidden="true" />;
}

export function PageLoader() {
  return (
    <div className="flex flex-col items-center justify-center h-64 gap-4" role="status" aria-live="polite">
      <div className="relative" aria-hidden="true">
        <div className="w-10 h-10 border-2 border-surface-4 rounded-full" />
        <div className="absolute inset-0 w-10 h-10 border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
      <p className="text-sm font-medium text-ink-muted">Loading…</p>
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-surface-3 rounded-lg animate-pulse-soft ${className}`} aria-hidden="true" />
  );
}
