'use client';

import { CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';

/** A stored id on the event page with its Copy button (Event ID, Request ID). */
export function AuditCopyableValue({ value, label }: { value: string; label: string }) {
  const { copy, copied } = useCopyToClipboard({
    successDescription: `${label} copied to clipboard`,
    errorDescription: `Unable to copy the ${label.toLowerCase()}`,
  });
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <TruncateText mono>{value}</TruncateText>
      <Button variant="bare" size="icon-inline" type="button" onClick={() => copy(value)} aria-label={`Copy ${label}`}>
        {copied ? <CheckIcon className="text-ods-success" /> : <Copy02Icon className="text-ods-text-secondary" />}
      </Button>
    </span>
  );
}
