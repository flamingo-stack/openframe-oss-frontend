'use client';
'use no memo';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useFragment } from 'react-relay';
import type { editMailboxForm_mailbox$key } from '@/__generated__/editMailboxForm_mailbox.graphql';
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

interface EditMailboxFormProps {
  mailbox: editMailboxForm_mailbox$key | null;
  /** The whole stored Block list, newest first (contract part D). */
  storedEntries: readonly StoredBlockListEntry[];
}

/**
 * Edit Mailbox (Figma 4679-130269): the send-only sign-in, the routing defaults and the Block list of a saved mailbox.
 * With no mailbox (the record is still being read, or the page is on its way elsewhere) it is the same form, locked:
 * nothing fetches and nothing submits.
 */
export function EditMailboxForm({ mailbox, storedEntries }: EditMailboxFormProps) {
  const data = useFragment(editMailboxFormFragment, mailbox);
  const stored = data ? toStoredDefaults(data) : null;
  const form = useForm<MailboxSettingsFormData>({
    resolver: zodResolver(mailboxSettingsSchema),
    defaultValues: stored ? { ...stored.values, blockList: blockListRowsOf(storedEntries) } : EMPTY_MAILBOX_SETTINGS,
  });
  const { save, busy } = useSaveMailbox({ mailboxId: data?.id ?? null, form, storedEntries });
  const locked = !data || busy;

  return (
    <MailboxPageFrame
      title={EDIT_MAILBOX_TITLE}
      actions={[{ ...SAVE_MAILBOX_ACTION, disabled: locked, loading: busy, onClick: form.handleSubmit(save) }]}
    >
      <SendAsSignInCard mailbox={data ?? null} disabled={busy} />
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
