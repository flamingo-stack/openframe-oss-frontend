import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

/** A line about the requester or the device, with what to do about it: a suggestion, or a warning. */
export function RequesterHint({
  children,
  tone = 'secondary',
}: {
  children: ReactNode;
  tone?: 'secondary' | 'warning';
}) {
  return (
    <div
      role={tone === 'warning' ? 'status' : undefined}
      className={cn(
        'flex flex-wrap items-center gap-[var(--spacing-system-xs)] text-h6',
        // A suggestion takes a full row of the form's field grid; the warning stands in its field's own cell.
        tone === 'warning' ? 'text-ods-warning' : 'col-span-full text-ods-text-secondary',
      )}
    >
      {children}
    </div>
  );
}
