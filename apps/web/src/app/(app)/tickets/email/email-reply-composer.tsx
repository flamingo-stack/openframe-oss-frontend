'use client';

import { ChatInput } from '@flamingo-stack/openframe-frontend-core';
import type { ComponentProps } from 'react';
import { ReplyChannelBar } from './reply-channel-bar';
import { TICKET_CLOSED_REPLY } from './reply-channels';
import type { ReplyComposerState } from './use-ticket-email-side';

type ChatInputProps = ComponentProps<typeof ChatInput>;

interface EmailReplyComposerProps extends Pick<ChatInputProps, 'onSend' | 'sending' | 'maxLength'> {
  /** The reply line: its channels (null while the email side is read), the one in use and the switch. */
  reply: ReplyComposerState;
  /** The ticket itself is still read. */
  loading: boolean;
  /** The ticket was closed over a draft: the draft stays, and no reply goes until it is reopened. */
  closed: boolean;
  /** Why the person may not reply at all (RBAC: "Needs Manage on Tickets"): the input is locked and says so. */
  refusedReason?: string;
}

/**
 * A ticket's composer where email-to-ticket is on (Figma tickets 9355-67458): the line saying where a reply goes, with
 * the switch between email and chat, over the input, in one frame. The send goes the way the line says (the client
 * chat's transport reads it). A reply that can reach no one locks it, and so does one not known yet.
 */
export function EmailReplyComposer({
  reply,
  loading,
  closed,
  refusedReason,
  onSend,
  sending,
  maxLength,
}: EmailReplyComposerProps) {
  const { channels, channel } = reply;
  const reachable = !!channels?.[channel].available;
  return (
    <div className="mt-[var(--spacing-system-xsf)] overflow-hidden rounded-lg border border-ods-border bg-ods-card focus-within:border-ods-accent">
      <ReplyChannelBar reply={reply} />
      <ChatInput
        placeholder="Write your reply..."
        disabled={loading || closed || !reachable || !!refusedReason}
        disabledPlaceholder={
          refusedReason ??
          (closed ? TICKET_CLOSED_REPLY : channels && !reachable ? 'Replies are not available' : 'Write your reply...')
        }
        onSend={onSend}
        sending={sending}
        // One limit on both channels: the ai-agent refuses a chat message over it, and a reply by email keeps it too,
        // so switching the channel never makes a draft unsendable.
        maxLength={maxLength}
        autoFocus={false}
        hideBorder
        className="!max-w-full"
      />
    </div>
  );
}
