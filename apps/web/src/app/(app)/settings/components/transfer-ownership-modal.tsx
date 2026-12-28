'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { transferOwnershipModalMutation } from '@/__generated__/transferOwnershipModalMutation.graphql';
import { authSessionQueryKey } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { usePermissionGate, useRolesGate } from '@/app/hooks/use-permission-gate';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { NewOwnerSelect } from './new-owner/new-owner-select';

const transferOwnershipModalMutationNode = graphql`
  mutation transferOwnershipModalMutation($newOwnerId: ID!) {
    transferOwnership(input: { newOwnerId: $newOwnerId }) {
      # Both people's access moves: every list and page reads it from these records.
      previousOwner {
        id
        roles
        ...personAccess_user
        ...userActionRequirements_user
      }
      newOwner {
        id
        roles
        ...userSummaryFields_user
        ...personAccess_user
        ...userActionRequirements_user
      }
    }
  }
`;

/** Whether the menus offer it: roles are drawn, and the signed-in person holds the permission, which is the Owner's. */
export function useCanTransferOwnership(): boolean {
  // Asked beside the permission: with roles off every permission is allowed, and the menus are the ones of before.
  const rolesOn = useRolesGate() === 'on';
  return usePermissionGate('OWNERSHIP_TRANSFER') === 'allowed' && rolesOn;
}

interface TransferOwnershipModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Hands the workspace to another person; the Owner stays, as an Admin. One form for each opening. */
export function TransferOwnershipModal(props: TransferOwnershipModalProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <TransferOwnershipForm key={openingKey} {...props} /> : null;
}

function TransferOwnershipForm({ isOpen, onClose }: TransferOwnershipModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore(state => state.user);
  const [newOwnerId, setNewOwnerId] = useState('');
  const [commit, isInFlight] = useMutation<transferOwnershipModalMutation>(transferOwnershipModalMutationNode);
  const organizationName = user?.organizationName || 'your organization';

  const transfer = () => {
    commit({
      variables: { newOwnerId },
      onCompleted: ({ transferOwnership }) => {
        const { name } = toUserSummary(transferOwnership.newOwner);
        toast({ title: 'Ownership transferred', description: `${name} is now the Owner`, variant: 'success' });
        // What the signed-in person may do now is `/me`'s to say.
        void queryClient.invalidateQueries({ queryKey: authSessionQueryKey });
        markListChanged('users');
        onClose();
      },
      onError: error => {
        toast({
          title: 'Ownership not transferred',
          description: getRelayErrorMessage(error, 'Failed to transfer the ownership'),
          variant: 'destructive',
        });
      },
    });
  };

  const close = () => {
    if (!isInFlight) onClose();
  };

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={close}
      className="md:max-w-[600px]"
      title="Transfer Ownership"
      footer={
        <>
          <Button type="button" variant="outline" className="flex-1" onClick={close} disabled={isInFlight}>
            Cancel
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={transfer}
            disabled={!newOwnerId || isInFlight}
            loading={isInFlight}
          >
            Transfer Ownership
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-[var(--spacing-system-l)] text-left">
        <p className="text-ods-text-primary text-h4">
          The person you choose becomes the Owner of {organizationName}, and you become an Admin. Only the new Owner can
          give the ownership back.
        </p>
        <NewOwnerSelect
          currentUserId={user?.id ?? ''}
          organizationName={organizationName}
          value={newOwnerId}
          onChange={setNewOwnerId}
          disabled={isInFlight}
          onlyMemberText={
            <>
              You&apos;re the only active member of {organizationName}, so there is no one to hand ownership to. Invite
              another member first.
            </>
          }
        />
      </div>
    </SimpleModal>
  );
}
