'use client';

import { TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useRemoveContactMutation as RemoveContactMutationType } from '@/__generated__/useRemoveContactMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { contactErrorMessage } from '../user-edit/contact-form';

const removeContactMutation = graphql`
  mutation useRemoveContactMutation($input: ProfileIdInput!) {
    removeContact(input: $input) {
      removedId
      userErrors {
        code
        message
        field
      }
    }
  }
`;

export const REMOVE_CONTACT_LABEL = 'Remove Contact';

const REMOVE_FAILED = 'Could not remove the contact';

/**
 * Remove Contact (CONTRACT.md 0.12 §1, `removeContact`): in the title's "…" menu of a contact, asked before it is done.
 * Only a person with no directory link in any state is a contact; the backend refuses anyone else (NOT_A_CONTACT), so
 * the action is not offered to them.
 */
export function useRemoveContact(
  profile: { id: string; name: string },
  removable: boolean,
): { menuActions: ActionsMenuGroup[]; confirmation: ReactNode } {
  const router = useRouter();
  const { toast } = useToast();
  const [commit, isRemoving] = useMutation<RemoveContactMutationType>(removeContactMutation);
  const [confirming, setConfirming] = useState(false);

  if (!removable) return { menuActions: [], confirmation: null };

  const remove = () => {
    commit({
      variables: { input: { id: profile.id } },
      onCompleted: ({ removeContact: { removedId, userErrors } }) => {
        if (removedId && userErrors.length === 0) {
          markListChanged('directoryUsers');
          toast({ title: 'Contact removed', description: `${profile.name} was removed.`, variant: 'success' });
          setConfirming(false);
          // The page is gone with the person: the list, not a back to it (or to its edit form).
          router.replace(routes.users.list);
          return;
        }
        setConfirming(false);
        toast({
          title: REMOVE_FAILED,
          description: [...new Set(userErrors.map(error => contactErrorMessage(error)))].join(' '),
          variant: 'destructive',
        });
      },
      onError: error => {
        toast({
          title: REMOVE_FAILED,
          description: getRelayErrorMessage(error, 'Try again in a moment.'),
          variant: 'destructive',
        });
      },
    });
  };

  return {
    menuActions: [
      {
        items: [
          {
            id: 'remove-contact',
            label: REMOVE_CONTACT_LABEL,
            icon: <TrashIcon className="h-5 w-5 text-ods-error" />,
            danger: true,
            disabled: isRemoving,
            onClick: () => setConfirming(true),
          },
        ],
      },
    ],
    confirmation: (
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${profile.name}?`}
        description={`${profile.name} is removed from the Users list. This can't be undone.`}
        confirmLabel={REMOVE_CONTACT_LABEL}
        variant="destructive"
        isPending={isRemoving}
        onConfirm={remove}
      />
    ),
  };
}
