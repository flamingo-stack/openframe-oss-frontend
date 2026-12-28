import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

/** The system's tooltip over a tray or menu bar icon, always open: it shows the product name, whole. */
export function OsTooltip({ side, children }: { side: 'top' | 'bottom'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm border border-ods-border bg-ods-card px-[var(--spacing-system-xs)] py-[var(--spacing-system-xxs)] text-ods-text-primary text-h6',
        side === 'top' ? 'bottom-full mb-[var(--spacing-system-m)]' : 'top-full mt-[var(--spacing-system-xs)]',
      )}
    >
      {children}
    </span>
  );
}
