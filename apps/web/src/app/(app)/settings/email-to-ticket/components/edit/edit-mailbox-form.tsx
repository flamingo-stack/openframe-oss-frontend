'use client';
'use no memo';

import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { graphql, useFragment, usePaginationFragment } from 'react-relay';
import type {
  editMailboxForm_mailbox$data,
  editMailboxForm_mailbox$key,
} from '@/__generated__/editMailboxForm_mailbox.graphql';
import type { editMailboxForm_query$key } from '@/__generated__/editMailboxForm_query.graphql';
import type { editMailboxFormBlockListPaginationQuery as BlockListPaginationQueryType } from '@/__generated__/editMailboxFormBlockListPaginationQuery.graphql';
import { blockListRowsOf, type StoredBlockListEntry } from '../../utils/block-list-rows';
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

/** The most entries one page holds (the API caps `first`): the view's query reads the first page with it, the form the rest. */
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
  /** The mailbox's level in the header's breadcrumbs, between the list and this page (`mailboxColumnParent`). */
  mailboxLevel: PageBreadcrumbParent;
}

const NO_ENTRIES: readonly StoredBlockListEntry[] = [];

/**
 * Edit Mailbox (Figma 4679-130269): the send-only sign-in, the routing defaults and the Block list of a saved mailbox.
 * The whole Block list is read before the form opens (QA D12): a save sends what changed against it, and a sender in a
 * page not read would look unblocked. Until then, and with no mailbox (the record is still being read, or the page is on
 * its way elsewhere), it is the same form, locked: nothing submits. A page that fails to load fails the page, whose
 * Retry reads the list again.
 */
export function EditMailboxForm({ mailbox, blockList, mailboxLevel }: EditMailboxFormProps) {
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
  const [pageError, setPageError] = useState<Error | null>(null);
  useEffect(() => {
    if (!hasNext || isLoadingNext || pageError) return;
    loadNext(EDIT_BLOCK_LIST_PAGE_SIZE, {
      onComplete: error => {
        if (error) setPageError(error);
      },
    });
  }, [hasNext, isLoadingNext, pageError, loadNext]);
  if (pageError) throw pageError;

  if (!data || !blockListData || hasNext) {
    return (
      <LoadingScope>
        <EditMailboxFields mailbox={null} storedEntries={NO_ENTRIES} mailboxLevel={mailboxLevel} />
      </LoadingScope>
    );
  }
  const storedEntries = blockListData.emailBlockList.edges.map(({ node }) => ({ id: node.id, value: node.value }));
  return <EditMailboxFields mailbox={data} storedEntries={storedEntries} mailboxLevel={mailboxLevel} />;
}

interface EditMailboxFieldsProps {
  mailbox: editMailboxForm_mailbox$data | null;
  storedEntries: readonly StoredBlockListEntry[];
  mailboxLevel: PageBreadcrumbParent;
}

/** The form over the whole stored Block list. It takes its values once, when it mounts. */
function EditMailboxFields({ mailbox, storedEntries, mailboxLevel }: EditMailboxFieldsProps) {
  const stored = mailbox ? toStoredDefaults(mailbox) : null;
  const form = useForm<MailboxSettingsFormData>({
    resolver: zodResolver(mailboxSettingsSchema),
    defaultValues: stored ? { ...stored.values, blockList: blockListRowsOf(storedEntries) } : EMPTY_MAILBOX_SETTINGS,
  });
  const { save, busy } = useSaveMailbox({ mailboxId: mailbox?.id ?? null, form, storedEntries });
  const locked = !mailbox || busy;

  return (
    <MailboxPageFrame
      title={EDIT_MAILBOX_TITLE}
      parents={[mailboxLevel]}
      actions={[{ ...SAVE_MAILBOX_ACTION, disabled: locked, loading: busy, onClick: form.handleSubmit(save) }]}
    >
      <SendAsSignInCard mailbox={mailbox} disabled={busy} />
      <MailboxDefaultsFields
        control={form.control}
        setValue={form.setValue}
        disabled={locked}
        stored={stored?.options}
      />
      <BlockListFields control={form.control} disabled={locked} />
    </MailboxPageFrame>
  );
}
