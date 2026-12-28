'use client';

import { DashboardInfoCard } from '@flamingo-stack/openframe-frontend-core';
import { InfoHint, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { mailboxStats_mailbox$key } from '@/__generated__/mailboxStats_mailbox.graphql';

const mailboxStatsFragment = graphql`
  fragment mailboxStats_mailbox on Mailbox {
    stats {
      received
      ticketsCreated
      held
      dropped
    }
  }
`;

// What the server counts as dropped (saas-lib `EmailDropReason`, every one but those it ignores). The QA pass found an
// email sent straight to the OpenFrame address only here, with nothing to say why (2026-12-01, Q10).
const DROPPED_HINT =
  "Emails that did not become tickets and were not held for review: from senders on the Block list, sent straight to the OpenFrame address instead of through forwarding, delivery failure reports, calendar replies, copies of OpenFrame's own replies and test emails, and repeats of an email already received.";

/** The four counters of the last 30 days (Figma 4527-132198; contract part A, `MailboxStats`). */
const CARDS = [
  { key: 'received', title: 'Emails received', hint: null },
  { key: 'ticketsCreated', title: 'Tickets', hint: null },
  { key: 'held', title: 'Held for review', hint: null },
  { key: 'dropped', title: 'Dropped', hint: DROPPED_HINT },
] as const;

/** The stat cards; in a loading scope (no record yet) each card draws its own loading state. */
export function MailboxStats({ mailbox }: { mailbox: mailboxStats_mailbox$key | null }) {
  const scoped = useLoadingScope();
  const fragment = useFragment(mailboxStatsFragment, mailbox);
  const read = scoped ? null : fragment?.stats;
  const stats = read && {
    received: read.received,
    ticketsCreated: read.ticketsCreated,
    held: read.held,
    dropped: read.dropped,
  };
  return (
    <div className="grid grid-cols-2 gap-[var(--spacing-system-m)] content-lg:grid-cols-4">
      {CARDS.map(card => (
        <DashboardInfoCard
          key={card.key}
          title={card.title}
          titleTag={card.hint && <InfoHint label={card.title}>{card.hint}</InfoHint>}
          value={stats ? stats[card.key] : ''}
          loading={stats == null}
        />
      ))}
    </div>
  );
}
