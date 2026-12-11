import type { ReactNode } from 'react';

/** One row of the panel: up to three cells side by side once the content is wide enough. */
export function DetailRow({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-m)] border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] last:border-b-0 content-md:grid-cols-3">
      {children}
    </div>
  );
}
