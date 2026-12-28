'use client';

import type { ChatEmailEnvelope } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { useState } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import {
  activeReplyChannel,
  type EmailReplyRoute,
  emailRouteOf,
  type ReplyChannel,
  type ReplyChannels,
  replyChannelsOf,
} from './reply-channels';
import type { TicketEmail } from './ticket-email-query';
import { type TicketEmailRows, ticketEmailRows } from './ticket-email-rows';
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
  /** The flag is on: emails draw as emails, a send may go by email, and a refused chat message is said as a refusal. */
  enabled: boolean;
  ticketId: string;
  /** The composer is on Reply by Email: the route a send goes by instead of a chat message. Null for chat. */
  replyRoute: EmailReplyRoute | null;
  /** What a send by email is drawn as until the stored reply is read: the addresses the ticket knows. Null for chat. */
  sendingEnvelope: ChatEmailEnvelope | null;
}

export interface TicketEmailSide {
  /** The `email-to-ticket` flag: the ticket page holds what depends on it until it answers. */
  gate: FeatureFlagGate;
  /** The matched person's name, for the end user's chat messages. */
  requesterName: string | undefined;
  /**
   * Who wrote the email the ticket came from, while the directory knows nobody by that address: a sender who can still be
   * added as a contact. None once the sender was matched, also after the ticket's requester was taken off it.
   */
  unmatchedSender: string | undefined;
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
  // The page stays mounted from one ticket to the next: a pick holds only on the ticket it was made on.
  const [pick, setPick] = useState<{ ticketId: string; channel: ReplyChannel } | null>(null);
  const picked = pick?.ticketId === ticketId ? pick.channel : null;
  const email = gate === 'on' ? (data ?? null) : null;
  const channels = email ? replyChannelsOf(email, closed) : null;
  const channel = channels ? activeReplyChannel(channels, picked) : 'chat';
  const route = emailRouteOf(channels, channel);
  return {
    gate,
    requesterName: email?.requester?.name || undefined,
    unmatchedSender: email?.requester ? undefined : email?.emailOrigin?.senderAddress,
    rows: ticketEmailRows(email),
    reply: { channels, channel, onChannelChange: next => setPick({ ticketId, channel: next }) },
    chat: {
      enabled: gate === 'on',
      ticketId,
      replyRoute: route,
      sendingEnvelope: sendingEnvelopeOf(email, channels, route),
    },
  };
}

/**
 * A reply by email as the thread draws it while it is being sent: from the mailbox the ticket's email came into, to the
 * recipient picked or the person who wrote, copied as the line above the composer says. The stored reply replaces it.
 */
function sendingEnvelopeOf(
  email: TicketEmail | null,
  channels: ReplyChannels | null,
  route: EmailReplyRoute | null,
): ChatEmailEnvelope | null {
  if (!email || !channels?.email.available || !route) return null;
  const to = route.to ?? email.emailOrigin?.senderAddress ?? email.requester?.email;
  const from = email.emailOrigin?.mailboxAddress;
  return {
    direction: 'OUTBOUND',
    from: from ? { address: from } : null,
    to: to ? [{ address: to }] : [],
    cc: channels.email.cc.map(address => ({ address })),
  };
}
