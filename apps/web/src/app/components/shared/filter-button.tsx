'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { UnreadCountBadge } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';

interface FilterButtonProps {
  /** Filter groups applied in the modal (customers, time range, …), not the values in them. */
  activeCount: number;
  onClick: () => void;
  disabled?: boolean;
}

/** Opens a list's filter modal; carries the number of filter groups applied in it. */
export function FilterButton({ activeCount, onClick, disabled }: FilterButtonProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <Button
        variant="outline"
        size="icon"
        onClick={onClick}
        disabled={disabled}
        aria-label={activeCount > 0 ? `Open filters (${activeCount} applied)` : 'Open filters'}
        leftIcon={<Filter02Icon className="text-ods-text-primary" />}
      />
      <UnreadCountBadge count={activeCount} />
    </span>
  );
}
