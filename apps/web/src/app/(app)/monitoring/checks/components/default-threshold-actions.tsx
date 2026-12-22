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
  requires,
}: {
  check: Check;
  onDialog: (dialog: CheckDialog) => void;
  mutations: CheckMutations;
  /** Manage on Monitoring (RBAC): unmet, Edit and Reset are drawn disabled with the reason. */
  requires: ActionRequirement;
}) {
  const changed = check.parameters.some(parameter => parameter.setForAllDevices);
  if (!changed) {
    return (
      <RequirementTooltip requires={requires}>
        <Button variant="outline" disabled={isUnmet(requires)} onClick={() => onDialog({ kind: 'edit-default' })}>
          Edit
        </Button>
      </RequirementTooltip>
    );
  }
  return (
    <ActionsMenuDropdown
      groups={[
        {
          requires,
          items: [
            {
              id: 'edit',
              label: 'Edit',
              disabled: mutations.isSaving,
              onClick: () => onDialog({ kind: 'edit-default' }),
            },
            {
              id: 'reset',
              label: 'Reset to default',
              disabled: mutations.isSaving,
              onClick: () => resetDefault(check, mutations),
            },
          ],
        },
      ]}
    />
  );
}
