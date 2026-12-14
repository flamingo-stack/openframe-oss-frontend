import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

const COLUMNS = { 1: null, 2: 'content-md:grid-cols-2', 3: 'content-md:grid-cols-3' } as const;

/** One row of the panel: up to `columns` cells side by side (three by default) once the content is wide enough. */
export function DetailRow({ children, columns = 3 }: { children: ReactNode; columns?: keyof typeof COLUMNS }) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-[var(--spacing-system-m)] border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] last:border-b-0',
        COLUMNS[columns],
      )}
    >
      {children}
    </div>
  );
}
