'use client';

import { graphql, useFragment } from 'react-relay';
import type { repliesSection_mailbox$key } from '@/__generated__/repliesSection_mailbox.graphql';
import { SendAsSignInCard } from '../sign-in/send-as-sign-in-card';

const repliesSectionFragment = graphql`
  fragment repliesSection_mailbox on Mailbox {
    ...sendAsSignInCard_mailbox
  }
`;

/** Replies on the setup page (Figma 4527:132452): the heading over the send-only sign-in. */
export function RepliesSection({ mailbox, disabled }: { mailbox: repliesSection_mailbox$key; disabled: boolean }) {
  const data = useFragment(repliesSectionFragment, mailbox);
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex flex-col">
        <h2 className="text-ods-text-primary text-h2">Replies</h2>
        <p className="text-ods-text-secondary text-h6">Choose the address customers see when you reply to a ticket.</p>
      </div>
      <SendAsSignInCard mailbox={data} disabled={disabled} />
    </section>
  );
}
