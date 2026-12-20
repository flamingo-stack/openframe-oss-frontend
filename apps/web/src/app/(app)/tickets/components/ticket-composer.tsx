'use client';

import { ChatInput } from '@flamingo-stack/openframe-frontend-core';
import { type ComponentProps, useState } from 'react';
import { CHAT_MESSAGE_MAX_LENGTH } from '@/lib/chat-message-limit';
import { drawsNewForm } from '@/lib/feature-flags';
import { EmailReplyComposer } from '../email/email-reply-composer';
import { TICKET_CLOSED_REPLY } from '../email/reply-channels';
import type { TicketEmailSide } from '../email/use-ticket-email-side';

interface TicketComposerProps extends Pick<ComponentProps<typeof ChatInput>, 'appearance' | 'onSend' | 'sending'> {
  /** The ticket itself is still read. */
  loading: boolean;
  isDirectMode: boolean;
  /** The ticket is resolved or archived. */
  isClosed: boolean;
  emailSide: Pick<TicketEmailSide, 'gate' | 'reply'>;
}

/**
 * The client chat's composer, on an open ticket in direct mode: part of the typical ticket, so it is drawn (locked)
 * while the ticket loads. A ticket closed while its composer is on screen (another person resolved it) locks it
 * instead of taking it away: the input holds the draft, and a reopen gives it back.
 */
export function TicketComposer({
  loading,
  isDirectMode,
  isClosed,
  emailSide,
  appearance,
  onSend,
  sending,
}: TicketComposerProps) {
  const open = !loading && isDirectMode && !isClosed;
  const [wasOpen, setWasOpen] = useState(open);
  if (open && !wasOpen) setWasOpen(true);

  if (!loading && !(isDirectMode && (!isClosed || wasOpen))) return null;

  // Locked until the email-to-ticket flag answers too: where a reply goes is known only then.
  const locked = loading || emailSide.gate === 'loading';
  if (drawsNewForm(emailSide.gate)) {
    return (
      <EmailReplyComposer
        reply={emailSide.reply}
        loading={locked}
        closed={isClosed}
        appearance={appearance}
        onSend={onSend}
        sending={sending}
        maxLength={CHAT_MESSAGE_MAX_LENGTH}
      />
    );
  }
  return (
    <ChatInput
      appearance={appearance}
      placeholder="Enter your Message..."
      disabled={locked || isClosed}
      disabledPlaceholder={isClosed ? TICKET_CLOSED_REPLY : 'Enter your Message...'}
      onSend={onSend}
      sending={sending}
      maxLength={CHAT_MESSAGE_MAX_LENGTH}
      autoFocus={false}
      className="mt-[var(--spacing-system-xsf)] !max-w-full rounded-lg bg-ods-card"
    />
  );
}
