'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { deleteRoleDialogMutation } from '@/__generated__/deleteRoleDialogMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import type { RoleRecord } from '../utils/role-record';
import { removeRole } from '../utils/role-store';

const deleteRoleDialogMutationNode = graphql`
  mutation deleteRoleDialogMutation($input: DeleteRoleInput!) {
    deleteRole(input: $input) {
      deletedRoleId
    }
  }
`;

interface DeleteRoleDialogProps {
  role: RoleRecord;
  isOpen: boolean;
  onClose: () => void;
  onDeleted: () => void;
  /** The backend did not delete it: what the page shows of the role is out of date. */
  onRefused: () => void;
}

/** Confirms deleting a custom role nobody holds. */
export function DeleteRoleDialog({ role, isOpen, onClose, onDeleted, onRefused }: DeleteRoleDialogProps) {
  const { toast } = useToast();
  const [commit, isPending] = useMutation<deleteRoleDialogMutation>(deleteRoleDialogMutationNode);

  const confirm = () => {
    commit({
      variables: { input: { id: role.id } },
      updater: store => {
        const deletedId = store.getRootField('deleteRole')?.getValue('deletedRoleId');
        if (deletedId) removeRole(store, deletedId);
      },
      onCompleted: () => {
        toast({ title: `${role.name} deleted`, description: 'Nobody held it.', variant: 'success' });
        onClose();
        onDeleted();
      },
      onError: error => {
        toast({
          title: `${role.name} not deleted`,
          description: getRelayErrorMessage(error, 'Failed to delete the role'),
          variant: 'destructive',
        });
        // Closed: the role behind it, read again, says who holds it now.
        onClose();
        onRefused();
      },
    });
  };

  return (
    <ConfirmDialog
      open={isOpen}
      onOpenChange={open => {
        if (!open && !isPending) onClose();
      }}
      title={`Delete "${role.name}"?`}
      description="Nobody holds it and no key uses it. It leaves the role list and the Role pickers."
      confirmLabel="Delete role"
      isPending={isPending}
      onConfirm={confirm}
    />
  );
}
