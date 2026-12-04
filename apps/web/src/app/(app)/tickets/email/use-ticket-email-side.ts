'use client';

import { useState } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { activeReplyChannel, type ReplyChannel, type ReplyChannels, replyChannelsOf } from './reply-channels';
import { type TicketEmailRows, ticketEmailRows } from './ticket-email-rows';
import type { EmailReplyTarget } from './use-email-reply-publisher';
import { useTicketEmail } from './use-ticket-email';

/** The composer's reply line: the channels, the one in use, and the switch between them. */
export interface ReplyComposerState {
  /** Null while the email side is read. */
  channels: ReplyChannels | null;
  channel: ReplyChannel;
  onChannelChange: (channel: ReplyChannel) => void;
}

/** What the ticket's client chat needs of the email side: whether emails draw as emails, and where a send goes. */
export interface TicketChatEmail {
  enabled: boolean;
  /** Read when a message is sent: the reply by email to send instead of a chat message, or null for chat. */
  replyTarget: () => EmailReplyTarget | null;
}

export interface TicketEmailSide {
  /** The `email-to-ticket` flag: the ticket page holds what depends on it until it answers. */
  gate: FeatureFlagGate;
  /** The matched person's name, for the end user's chat messages. */
  requesterName: string | undefined;
  rows: TicketEmailRows;
  reply: ReplyComposerState;
  chat: TicketChatEmail;
}

/**
 * A ticket's email side (email-to-ticket, contract part C), read only where the backend serves it, which the flag says:
 * its rows in Ticket Details, the person it was matched to, the channels a reply can take and the one the composer is on.
 */
export function useTicketEmailSide(ticketId: string, { closed }: { closed: boolean }): TicketEmailSide {
  const gate = useFeatureFlagGate('email-to-ticket');
  const { data } = useTicketEmail(ticketId, { enabled: gate === 'on' });
  const [picked, setPicked] = useState<ReplyChannel | null>(null);
  const email = gate === 'on' ? (data ?? null) : null;
  const channels = email ? replyChannelsOf(email, closed) : null;
  const channel = channels ? activeReplyChannel(channels, picked) : 'chat';
  const route = channels && channel === 'email' && channels.email.available ? channels.email.route : null;
  return {
    gate,
    requesterName: email?.requester?.name || undefined,
    rows: ticketEmailRows(email),
    reply: { channels, channel, onChannelChange: setPicked },
    chat: { enabled: gate === 'on', replyTarget: () => (route ? { ticketId, ...route } : null) },
  };
}
