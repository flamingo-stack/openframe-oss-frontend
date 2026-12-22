'use client';

import {
  type ActionRequirement,
  ActionsMenuDropdown,
  Button,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import type { CheckDialog } from './check-dialogs';

/** Add Exception, and once there are exceptions, a menu that deletes them all. */
export function ExceptionsActions({
  hasExceptions,
  onDialog,
  requires,
}: {
  hasExceptions: boolean;
  onDialog: (dialog: CheckDialog) => void;
  /** Manage on Monitoring (RBAC): unmet, Add Exception and Delete All are drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  return (
    <div className="flex items-center gap-[var(--spacing-system-xs)]">
      <RequirementTooltip requires={requires}>
        <Button
          variant="outline"
          disabled={isUnmet(requires)}
          onClick={() => onDialog({ kind: 'override', editing: null })}
        >
          Add Exception
        </Button>
      </RequirementTooltip>
      {hasExceptions && (
        <ActionsMenuDropdown
          groups={[
            {
              requires,
              items: [
                { id: 'delete-all', label: 'Delete All Exceptions', onClick: () => onDialog({ kind: 'delete-all' }) },
              ],
            },
          ]}
        />
      )}
    </div>
  );
}
