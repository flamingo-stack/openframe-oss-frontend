'use client';

import { graphql, readInlineData, useMutation } from 'react-relay';
import type { mailboxErrors_userError$key } from '@/__generated__/mailboxErrors_userError.graphql';
import type { useBlockListMutationsAddMutation as AddMutationType } from '@/__generated__/useBlockListMutationsAddMutation.graphql';
import type { useBlockListMutationsRemoveMutation as RemoveMutationType } from '@/__generated__/useBlockListMutationsRemoveMutation.graphql';
import {
  mailboxErrorsUserErrorFragment,
  mailboxRequestErrorMessage,
  mailboxUserErrorMessage,
} from '../../utils/mailbox-errors';
import type { BlockListEntryAdd, BlockListEntryRemove } from './save-block-list';

// The details page's table reads one page of the list, with no connection to edit: the save marks the list changed
// (`useSaveMailbox`) and the table reads its page again.
const addMutation = graphql`
  mutation useBlockListMutationsAddMutation($input: AddEmailBlockListEntryInput!) {
    addEmailBlockListEntry(input: $input) {
      entry {
        id
        value
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

const removeMutation = graphql`
  mutation useBlockListMutationsRemoveMutation($input: RemoveEmailBlockListEntryInput!) {
    removeEmailBlockListEntry(input: $input) {
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

/** Removing an entry someone else already removed is what the save wanted anyway. */
const ENTRY_NOT_FOUND = 'EMAIL_BLOCK_LIST_ENTRY_NOT_FOUND';

function codeOf(ref: mailboxErrors_userError$key): string {
  return readInlineData(mailboxErrorsUserErrorFragment, ref).code;
}

/**
 * Adding and removing one Block list entry of a mailbox, each as a promise of its outcome. With no mailbox (the page is
 * still reading it) there is nothing to change: nothing calls them before Save, which is locked until then.
 */
export function useBlockListMutations(mailboxId: string): { add: BlockListEntryAdd; remove: BlockListEntryRemove } {
  const [commitAdd] = useMutation<AddMutationType>(addMutation);
  const [commitRemove] = useMutation<RemoveMutationType>(removeMutation);

  const add: BlockListEntryAdd = value =>
    new Promise(resolve => {
      commitAdd({
        variables: { input: { mailboxId, value } },
        onCompleted: ({ addEmailBlockListEntry: { entry, userErrors } }) => {
          const [refusal] = userErrors;
          if (refusal || !entry) {
            resolve({ error: refusal ? mailboxUserErrorMessage(refusal) : 'Try again in a moment.' });
            return;
          }
          resolve({ entry: { id: entry.id, value: entry.value } });
        },
        onError: error => resolve({ error: mailboxRequestErrorMessage(error) }),
      });
    });

  const remove: BlockListEntryRemove = id =>
    new Promise(resolve => {
      commitRemove({
        variables: { input: { id } },
        onCompleted: ({ removeEmailBlockListEntry: { userErrors } }) => {
          const [refusal] = userErrors;
          resolve(refusal && codeOf(refusal) !== ENTRY_NOT_FOUND ? { error: mailboxUserErrorMessage(refusal) } : {});
        },
        onError: error => resolve({ error: mailboxRequestErrorMessage(error) }),
      });
    });

  return { add, remove };
}
