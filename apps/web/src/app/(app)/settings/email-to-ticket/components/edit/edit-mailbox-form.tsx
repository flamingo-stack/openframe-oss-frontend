'use client';
'use no memo';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useFragment, usePaginationFragment } from 'react-relay';
import type { editMailboxForm_mailbox$key } from '@/__generated__/editMailboxForm_mailbox.graphql';
import type { editMailboxForm_query$key } from '@/__generated__/editMailboxForm_query.graphql';
import type { editMailboxFormBlockListPaginationQuery as BlockListPaginationQueryType } from '@/__generated__/editMailboxFormBlockListPaginationQuery.graphql';
import { blockListRowsOf } from '../../utils/block-list-rows';
import { mailboxRequestErrorMessage } from '../../utils/mailbox-errors';
import { BlockListFields } from '../form/block-list-fields';
import {
  EMPTY_MAILBOX_SETTINGS,
  type MailboxSettingsFormData,
  mailboxSettingsSchema,
  toStoredDefaults,
} from '../form/mailbox-defaults';
import { MailboxDefaultsFields } from '../form/mailbox-defaults-fields';
import { MailboxPageFrame, SAVE_MAILBOX_ACTION } from '../shared/mailbox-page-frame';
import { SendAsSignInCard } from '../sign-in/send-as-sign-in-card';
import { useSaveMailbox } from './use-save-mailbox';

export const EDIT_MAILBOX_TITLE = 'Edit Mailbox';

const editMailboxFormFragment = graphql`
  fragment editMailboxForm_mailbox on Mailbox {
    id
    ...mailboxDefaults_mailbox
    ...sendAsSignInCard_mailbox
  }
`;

/** The most entries one page holds (the API caps `first`): the view's query reads the first page with it. */
export const EDIT_BLOCK_LIST_PAGE_SIZE = 100;

// The stored Block list, newest first (contract part D). It pages by entry id, so what a save adds comes before the
// pages not read yet, and what it removes moves none of them: the connection only ever grows at its end.
const editMailboxFormBlockListFragment = graphql`
  fragment editMailboxForm_query on Query
  @refetchable(queryName: "editMailboxFormBlockListPaginationQuery")
  @argumentDefinitions(mailboxId: { type: "ID!" }, first: { type: "Int!" }, after: { type: "String" }) {
    emailBlockList(mailboxId: $mailboxId, first: $first, after: $after)
      @connection(key: "editMailboxForm_emailBlockList") {
      edges {
        node {
          id
          value
        }
      }
    }
  }
`;

interface EditMailboxFormProps {
  mailbox: editMailboxForm_mailbox$key | null;
  blockList: editMailboxForm_query$key | null;
}

/**
 * Edit Mailbox (Figma 4679-130269): the send-only sign-in, the routing defaults and the Block list of a saved mailbox,
 * a page at a time: Load More reads the next one under the rows (QA D12).
 * With no mailbox (the record is still being read, or the page is on its way elsewhere) it is the same form, locked:
 * nothing fetches and nothing submits.
 */
export function EditMailboxForm({ mailbox, blockList }: EditMailboxFormProps) {
  const { toast } = useToast();
  const data = useFragment(editMailboxFormFragment, mailbox);
  const {
    data: blockListData,
    loadNext,
    hasNext,
    isLoadingNext,
  } = usePaginationFragment<BlockListPaginationQueryType, editMailboxForm_query$key>(
    editMailboxFormBlockListFragment,
    blockList,
  );
  const storedEntries = (blockListData?.emailBlockList.edges ?? []).map(({ node }) => ({
    id: node.id,
    value: node.value,
  }));
  const stored = data ? toStoredDefaults(data) : null;
  const form = useForm<MailboxSettingsFormData>({
    resolver: zodResolver(mailboxSettingsSchema),
    defaultValues: stored ? { ...stored.values, blockList: blockListRowsOf(storedEntries) } : EMPTY_MAILBOX_SETTINGS,
  });
  const { save, busy } = useSaveMailbox({ mailboxId: data?.id ?? null, form, storedEntries });
  const locked = !data || busy;
  const loadMoreEntries = () => {
    loadNext(EDIT_BLOCK_LIST_PAGE_SIZE, {
      onComplete: error => {
        if (!error) return;
        toast({
          title: 'Could not load more senders',
          description: mailboxRequestErrorMessage(error),
          variant: 'destructive',
        });
      },
    });
  };

  return (
    <MailboxPageFrame
      title={EDIT_MAILBOX_TITLE}
      actions={[
        {
          ...SAVE_MAILBOX_ACTION,
          // A save rewrites the rows from what it was sent: a page that landed in the middle of it would lose its rows.
          disabled: locked || isLoadingNext,
          loading: busy,
          onClick: form.handleSubmit(save),
        },
      ]}
    >
      <SendAsSignInCard mailbox={data ?? null} disabled={busy} />
      <MailboxDefaultsFields
        control={form.control}
        setValue={form.setValue}
        disabled={locked}
        stored={stored?.options}
      />
      <BlockListFields
        control={form.control}
        disabled={locked}
        stored={{ entries: storedEntries, hasMore: hasNext, isLoadingMore: isLoadingNext, onLoadMore: loadMoreEntries }}
      />
    </MailboxPageFrame>
  );
}
