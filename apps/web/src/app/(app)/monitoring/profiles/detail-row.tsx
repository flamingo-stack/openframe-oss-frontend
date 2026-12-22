import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { Children, type ReactNode } from 'react';

const COLUMNS = { 1: null, 2: 'content-md:grid-cols-2', 3: 'content-md:grid-cols-3' } as const;

/**
 * One row of the panel: up to `columns` cells side by side (three by default) once the content is wide enough. Narrower,
 * each cell is a line of its own, and of three cells the first two share one.
 */
export function DetailRow({ children, columns = 3 }: { children: ReactNode; columns?: keyof typeof COLUMNS }) {
  const paired = Children.count(children) === 3;
  return (
    <div
      className={cn(
        'grid border-b border-ods-border last:border-b-0 content-md:gap-[var(--spacing-system-m)] content-md:px-[var(--spacing-system-m)] content-md:py-[var(--spacing-system-s)]',
        paired ? 'grid-cols-2' : 'grid-cols-1',
        COLUMNS[columns],
      )}
    >
      {Children.map(children, (cell, index) => (
        <div
          className={cn(
            'flex min-w-0 px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] content-md:p-0',
            index >= (paired ? 2 : 1) && 'border-t border-ods-border content-md:border-t-0',
            paired && index === 2 && 'col-span-2 content-md:col-span-1',
          )}
        >
          {cell}
        </div>
      ))}
    </div>
  );
}
