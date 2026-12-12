import { UtensilsCrossed, MapPin, Sparkles } from 'lucide-react';

interface PublicHeaderProps {
  /** When known, shows the customer's table instead of the generic badge. */
  tableNumber?: number | null;
}

/** Minimal branded header shared by the customer-facing self-order pages. */
export function PublicHeader({ tableNumber }: PublicHeaderProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-edge bg-surface-1/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-brand-fg" aria-hidden="true">
          <UtensilsCrossed className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight text-ink-primary">Indus Café</p>
          <p className="text-2xs text-ink-muted">Order from your table</p>
        </div>
        {tableNumber ? (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
            <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Table {tableNumber}
          </span>
        ) : (
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface-2 px-3 py-1 text-xs font-medium text-ink-secondary">
            <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Self order
          </span>
        )}
      </div>
    </header>
  );
}
