'use client';

import { InboxArrowUpIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * An archived row's one action. A button rather than a menu: everything else belongs to rows that are live, and a
 * dropdown holding a single item is a click of pure ceremony. With no `onClick` (the list is being read) it is inert.
 */
export function UnarchiveButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      onClick={onClick}
      variant="outline"
      size="icon"
      leftIcon={<InboxArrowUpIcon className="h-5 w-5" />}
      aria-label={label}
      disabled={disabled || !onClick}
      className="bg-ods-card"
    />
  );
}
