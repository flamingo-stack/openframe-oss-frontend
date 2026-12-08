'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { UnreadCountBadge } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * Filter groups set in the Filter Tickets modal. Search and tags are drawn beside the
 * button, so they are not counted: the badge is for what the page does not show.
 */
export function countModalFilters(filters: {
  organizationIds?: readonly string[];
  assigneeIds?: readonly string[];
  unreadOnly?: boolean;
  activity?: readonly string[];
  status?: readonly string[];
}): number {
  return [
    filters.organizationIds?.length,
    filters.assigneeIds?.length,
    filters.unreadOnly,
    filters.activity?.length,
    filters.status?.length,
  ].filter(Boolean).length;
}

interface TicketsFilterButtonProps {
  activeCount: number;
  onClick: () => void;
}

/** Opens the Filter Tickets modal; carries the number of filter groups applied in it. */
export function TicketsFilterButton({ activeCount, onClick }: TicketsFilterButtonProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <Button
        variant="outline"
        size="icon"
        onClick={onClick}
        aria-label={activeCount > 0 ? `Open filters (${activeCount} applied)` : 'Open filters'}
        leftIcon={<Filter02Icon className="text-ods-text-primary" />}
      />
      <UnreadCountBadge count={activeCount} />
    </span>
  );
}
