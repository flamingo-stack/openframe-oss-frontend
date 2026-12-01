'use client';

import { CURSOR_PAGER_KEYS, prefixedParamName, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { TICKETS_ON_HOLD_TITLE } from '../../utils/held-email-presentation';
import { HeldEmailsTable } from './held-emails-table';

/**
 * The list's URL prefix: a section of the mailbox's details page (`?id=`), beside the Block list, so its pager and
 * funnel keys are its own (`heldCursor`, `heldReason`).
 */
const HELD_PREFIX = 'held';
const HELD_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(HELD_PREFIX, key));

/**
 * The Tickets on Hold tab of a mailbox's details page (Figma settings 6236-119813): the emails that reached this
 * mailbox and did not become tickets, with the reason funnel, Discard and Create Ticket.
 */
export function MailboxHeldEmails({ mailboxId }: { mailboxId: string }) {
  const { params, setParam } = useApiParams(
    { heldReason: { type: 'array', default: [] } },
    { resetKeys: HELD_PAGER_PARAMS, resetHistory: 'push' },
  );
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">{TICKETS_ON_HOLD_TITLE}</h2>
      <TableLayoutScope>
        <HeldEmailsTable
          mailboxId={mailboxId}
          search=""
          reasons={params.heldReason}
          onReasonsChange={next => setParam('heldReason', next)}
          prefix={HELD_PREFIX}
        />
      </TableLayoutScope>
    </section>
  );
}
