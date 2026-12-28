import type { ReactNode } from 'react';

/** A tab with no rows. */
export function AuditNoRows({ children }: { children: ReactNode }) {
  return (
    <p className="px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
      {children}
    </p>
  );
}
