'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { MemoryPanel } from '@/app/(app)/mingo/memory/components/memory-panel';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { CustomerTabHeader } from './customer-tab-header';

interface CustomerMemoryTabProps {
  organizationId: string;
  /** The customer's name, for Add Rule's customer field and the loaded-rules line; `null` while it loads. */
  organizationName: string | null;
}

/**
 * What Mingo keeps about this customer (brief 5.6): the customer's rules and notes, Mingo › Memory's list fixed to
 * the customer, its params under `memory` beside the page's own `tab`.
 */
export function CustomerMemoryTab({ organizationId, organizationName }: CustomerMemoryTabProps) {
  // Add Rule writes to Memory (Manage on Mingo, RBAC): drawn disabled with the reason without it.
  const manage = usePermissionRequirement('MINGO_MANAGE');
  return (
    <MemoryPanel
      organization={{ id: organizationId, name: organizationName }}
      prefix="memory"
      storageKey="customer-memory"
      frame={({ addRule, content }) => (
        <div className="flex flex-col gap-[var(--spacing-system-l)]">
          <CustomerTabHeader
            title="Memory"
            rightActions={
              addRule ? (
                <ResponsiveActionButton
                  label="Add Rule"
                  icon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
                  onClick={addRule}
                  requires={manage}
                />
              ) : null
            }
          />
          {content}
        </div>
      )}
    />
  );
}
