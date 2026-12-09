import type { ReactNode } from 'react';

/** A bordered card of value-over-label cells, row by row: the profile's details and a device's enrollment. */
export function DetailPanel({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-[6px] border border-ods-border bg-ods-card">{children}</div>;
}

/** One row of the panel: up to three cells side by side once the content is wide enough. */
export function DetailRow({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] last:border-b-0 content-md:grid-cols-3">
      {children}
    </div>
  );
}
