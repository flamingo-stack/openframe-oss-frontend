'use client';

import {
  type ActionRequirement,
  ActionsMenuDropdown,
  Button,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { resetDefault } from '../hooks/check-actions';
import type { CheckMutations } from '../hooks/use-check-mutations';
import type { Check } from '../utils/check-transform';
import type { CheckDialog } from './check-dialogs';

/** Edit the default; once it differs from the built-in one, a menu that can also reset it. */
export function DefaultThresholdActions({
  check,
  onDialog,
  mutations,
  pending,
  requires,
}: {
  check: Check;
  onDialog: (dialog: CheckDialog) => void;
  mutations: CheckMutations;
  /** Whether they may edit is not known yet: Edit and Reset are drawn disabled, with no reason. */
  pending: boolean;
  /** Manage on Monitoring (RBAC): unmet, Edit and Reset are drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  const changed = check.parameters.some(parameter => parameter.setForAllDevices);
  if (!changed) {
    return (
      <RequirementTooltip requires={requires}>
        <Button
          variant="outline"
          disabled={pending || isUnmet(requires)}
          onClick={() => onDialog({ kind: 'edit-default' })}
        >
          Edit
        </Button>
      </RequirementTooltip>
    );
  }
  const busy = pending || mutations.isSaving;
  return (
    <ActionsMenuDropdown
      groups={[
        {
          requires,
          items: [
            {
              id: 'edit',
              label: 'Edit',
              disabled: busy,
              onClick: () => onDialog({ kind: 'edit-default' }),
            },
            {
              id: 'reset',
              label: 'Reset to default',
              disabled: busy,
              onClick: () => resetDefault(check, mutations),
            },
          ],
        },
      ]}
    />
  );
}
