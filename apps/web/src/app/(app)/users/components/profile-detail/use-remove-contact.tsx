'use client';

import { UserXmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useRemoveContactMutation as RemoveContactMutationType } from '@/__generated__/useRemoveContactMutation.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { presentationFor } from '@/lib/exhaustive-map';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { useRefreshProfile } from './use-refresh-profile';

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

/** Design's messages (Figma IAM, 10.1) for the refusals `removeContact` can give. */
const REMOVE_ERROR_MESSAGES = {
  PROFILE_NOT_FOUND: 'This person no longer exists. Refresh the page.',
  NOT_A_CONTACT: "You can't do this for this person. Refresh the page.",
  PROFILE_FOLDED: 'This person was joined with another profile. Open that profile to continue.',
} as const;

function removeErrorMessage(error: { readonly code: string; readonly message: string }): string {
  return presentationFor(REMOVE_ERROR_MESSAGES, error.code) ?? (error.message || 'Try again in a moment.');
}

/**
 * Remove Contact (CONTRACT.md 0.12 §1, `removeContact`; Figma IAM, 7.3 and 7.4): in the title's "…" menu of a contact,
 * asked before it is done. Only a person with no directory link in any state is a contact; the backend refuses anyone
 * else (NOT_A_CONTACT), so the action is not offered to them. After a refusal the person is read again: the page shows
 * who they are now, or opens the profile they were joined with.
 */
export function useRemoveContact(
  profile: { id: string; name: string },
  removable: boolean,
): { menuItems: ActionsMenuItem[]; confirmation: ReactNode } {
  const router = useRouter();
  const { toast } = useToast();
  const refreshProfile = useRefreshProfile();
  const [commit, isRemoving] = useMutation<RemoveContactMutationType>(removeContactMutation);
  const [confirming, setConfirming] = useState(false);

  if (!removable) return { menuItems: [], confirmation: null };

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
        refreshProfile(profile.id);
        toast({
          title: REMOVE_FAILED,
          description: [...new Set(userErrors.map(removeErrorMessage))].join(' '),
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
    menuItems: [
      {
        id: 'remove-contact',
        label: REMOVE_CONTACT_LABEL,
        icon: <UserXmarkIcon className="h-5 w-5 text-ods-error" />,
        danger: true,
        disabled: isRemoving,
        onClick: () => setConfirming(true),
      },
    ],
    confirmation: (
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={REMOVE_CONTACT_LABEL}
        description={`${profile.name} is removed from Users and can't be picked as a requester. You can't undo this.`}
        extraContent={
          <p className="text-ods-text-secondary text-h6">Tickets keep the contact's name and first phone.</p>
        }
        confirmLabel={REMOVE_CONTACT_LABEL}
        variant="destructive"
        isPending={isRemoving}
        onConfirm={remove}
      />
    ),
  };
}
