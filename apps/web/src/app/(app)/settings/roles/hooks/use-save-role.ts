'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useSaveRoleMutation } from '@/__generated__/useSaveRoleMutation.graphql';
import { getRelayErrorCodes, getRelayErrorMessage } from '@/lib/handle-api-error';
import { type RoleDraft, updateInput, withEdits } from '../utils/role-draft';
import type { RoleRecord } from '../utils/role-record';

const saveRoleMutation = graphql`
  mutation useSaveRoleMutation($input: UpdateRoleInput!) {
    updateRole(input: $input) {
      role {
        id
        ...roleRecord_role
      }
    }
  }
`;

/** Saves the edits of a role. A refusal leaves them, over the roles read again: the page showed something out of date. */
export function useSaveRole({
  onSaved,
  refetch,
}: {
  onSaved: (draft: RoleDraft) => void;
  refetch: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [commit, isSaving] = useMutation<useSaveRoleMutation>(saveRoleMutation);
  const [takenName, setTakenName] = useState<string | null>(null);

  const save = (role: RoleRecord, draft: RoleDraft) => {
    const { name } = withEdits(role, draft);
    commit({
      variables: { input: updateInput(role, draft) },
      onCompleted: () => {
        toast({
          title: `${name.trim()} saved`,
          description: 'People get the change at their next request; nobody has to sign in again.',
          variant: 'success',
        });
        onSaved(draft);
      },
      onError: error => {
        const codes = getRelayErrorCodes(error);
        if (codes.includes('ROLE_NAME_TAKEN')) setTakenName(name);
        toast({
          title: `${role.name} not saved`,
          description: codes.includes('VERSION_CONFLICT')
            ? 'Someone else changed the role while you were editing. Your changes are kept: check them, then save again.'
            : getRelayErrorMessage(error, 'Failed to save the role'),
          variant: 'destructive',
        });
        void refetch();
      },
    });
  };

  return { save, isSaving, takenName };
}
