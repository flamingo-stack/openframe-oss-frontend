import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { Children, type ReactNode } from 'react';

const COLUMNS = { 1: null, 2: 'content-md:grid-cols-2', 3: 'content-md:grid-cols-3' } as const;

/**
 * One row of the panel: up to `columns` cells side by side (three by default) once the content is wide enough.
 * Narrower, each cell is a line of its own. A `divided` row (a three-column one, unless told otherwise) rules those
 * lines apart, and of three cells the first two share a line.
 */
export function DetailRow({
  children,
  columns = 3,
  divided = columns === 3,
}: {
  children: ReactNode;
  columns?: keyof typeof COLUMNS;
  divided?: boolean;
}) {
  if (!divided)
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
