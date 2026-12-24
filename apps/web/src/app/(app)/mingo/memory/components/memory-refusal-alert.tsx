'use client';

import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * What the server refused on the last save of a Memory fact, where the fact is edited (the fact dialog, an approval
 * card): a toast is gone before the text is shortened. The lengths are the server's to decide (a Rule's token cost
 * depends on how it is rendered), so the form does not guess. `warning` is for a refusal that is no failure: someone else
 * has to approve.
 */
export function MemoryRefusalAlert({ message, variant = 'error' }: { message: string; variant?: 'error' | 'warning' }) {
  return (
    <Alert
      // A tall dialog or a long thread scrolls: bring the refusal into view the moment it appears.
      ref={node => node?.scrollIntoView({ block: 'nearest' })}
      variant={variant}
      role="alert"
      className="flex items-start gap-[var(--spacing-system-xs)] p-[var(--spacing-system-s)]"
    >
      <span className="shrink-0">
        <AlertTriangleIcon size={20} />
      </span>
      <p className="break-words text-h6">{message}</p>
    </Alert>
  );
}
