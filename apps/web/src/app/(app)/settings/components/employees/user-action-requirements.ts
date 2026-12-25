'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, readInlineData } from 'react-relay';
import type { userActionRequirements_user$key } from '@/__generated__/userActionRequirements_user.graphql';
import { useCustomerScopeGate } from '@/app/hooks/use-permission-gate';
import { accessRefusalReason } from '@/lib/access';

const userActionRequirementsFragment = graphql`
  fragment userActionRequirements_user on User @inline {
    canEdit
    canRemove
    reason
  }
`;

/**
 * What the backend says the signed-in person may do to another one (roles on), as the menus take it. It gives one
 * reason, for changing the access; for anyone but themselves the same one stops the removal.
 */
export function userActionRequirements(ref: userActionRequirements_user$key): {
  changeAccess: ActionRequirement;
  remove: ActionRequirement;
} {
  const { canEdit, canRemove, reason: refusal } = readInlineData(userActionRequirementsFragment, ref);
  const reason = accessRefusalReason(refusal) ?? 'You cannot change this person';
  return { changeAccess: { met: canEdit, reason }, remove: { met: canRemove, reason } };
}

/** The action and its dialog are named for what they change: customers only while they can be picked. */
export function useAccessActionLabel(): string {
  return useCustomerScopeGate() === 'on' ? 'Change role and customers' : 'Change role';
}
