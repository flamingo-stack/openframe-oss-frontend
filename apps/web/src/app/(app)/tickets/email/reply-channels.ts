import type { TicketEmail, TicketEmailReply, TicketEmailReplyUnavailableReason } from './ticket-email-query';

/** A closed ticket takes no reply by email: said on the email channel and on a refused send alike. */
export const TICKET_CLOSED_REPLY = 'The ticket is closed. Reopen it to reply.';

const EMAIL_UNAVAILABLE: Record<TicketEmailReplyUnavailableReason, string> = {
  NO_MAILBOX: 'No support mailbox is connected. Connect one in Settings → Email to ticket.',
  MAILBOX_CANNOT_SEND: "Replies by email are off: nobody has signed in to reply from this ticket's mailbox.",
  NO_RECIPIENT: 'There is no email address to reply to.',
  TICKET_CLOSED: TICKET_CLOSED_REPLY,
};

/**
 * Several people use the ticket's device and none is suggested (D33): the reply needs a pick, and picking is not drawn
 * yet (plan Q-D3), so Reply by Email waits for it.
 */
const RECIPIENT_NOT_PICKED =
  'Several people use this device and none is the main user, so who gets the reply cannot be chosen here yet.';

/** The API says email is available but gives no mailbox to leave through: not expected, said rather than sent. */
const NO_MAILBOX_OFFERED = 'No mailbox can send this reply right now.';

export type ReplyChannel = 'email' | 'chat';

/** Where a reply by email goes: the mailbox only when there is a choice, the recipient only when it was a pick. */
export interface EmailReplyRoute {
  mailboxId?: string;
  to?: string;
}

/** What the composer offers and, for a channel it does not, why (contract part C, F64). */
export interface ReplyChannels {
  chat: { available: true } | { available: false; reason: string };
  email: { available: true; route: EmailReplyRoute } | { available: false; reason: string };
  /** The ticket came from an email: a reply by email lands in that thread. */
  fromEmail: boolean;
}

/** Why Reply in Chat cannot reach the customer: the API says whether, the ticket says why (contract part C, Fields). */
function chatUnavailableReason(email: TicketEmail, closed: boolean): string {
  if (closed) return 'The ticket is closed. Reopen it to chat.';
  if (email.emailOrigin && !email.requester) {
    return 'The sender is not matched to a directory user, so there is no device to chat with.';
  }
  if (email.requester && email.requester.linkedDevices.length === 0) {
    return 'The requester has no device with OpenFrame, so there is no one to chat with.';
  }
  return 'There is no device to chat with.';
}

/**
 * The route the server's rules already decided (contract part C, `sendTicketReply`): the mailbox is named only when
 * several can send (the suggested one), the recipient only when the device's people are the options (the suggested one).
 */
function emailChannel(reply: TicketEmailReply | null): ReplyChannels['email'] {
  if (!reply?.available) {
    const reason = reply?.unavailableReason;
    return { available: false, reason: reason ? EMAIL_UNAVAILABLE[reason] : NO_MAILBOX_OFFERED };
  }
  const mailbox = reply.mailboxes.find(entry => entry.suggested) ?? reply.mailboxes[0];
  if (!mailbox) return { available: false, reason: NO_MAILBOX_OFFERED };
  const route: EmailReplyRoute = reply.mailboxes.length > 1 ? { mailboxId: mailbox.mailbox.id } : {};
  if (reply.toOptions.length === 0) return { available: true, route };
  const picked = reply.toOptions.find(option => option.suggested);
  return picked
    ? { available: true, route: { ...route, to: picked.address } }
    : { available: false, reason: RECIPIENT_NOT_PICKED };
}

export function replyChannelsOf(email: TicketEmail, closed: boolean): ReplyChannels {
  return {
    chat: email.chatReplyAvailable
      ? { available: true }
      : { available: false, reason: chatUnavailableReason(email, closed) },
    email: emailChannel(email.emailReply),
    fromEmail: email.emailOrigin != null,
  };
}

/**
 * The channel the composer opens on (F64): the one there is when only one is; with both, email on a ticket that came
 * from an email and chat on any other. (F64 opens on the requester's last message's channel; the thread does not tell
 * the composer that yet, so the ticket's origin stands in.)
 */
export function defaultReplyChannel(channels: ReplyChannels): ReplyChannel {
  if (channels.email.available && !channels.chat.available) return 'email';
  if (channels.chat.available && !channels.email.available) return 'chat';
  return channels.fromEmail ? 'email' : 'chat';
}

/** The channel in use: the one picked while it is still offered, else the default. */
export function activeReplyChannel(channels: ReplyChannels, picked: ReplyChannel | null): ReplyChannel {
  if (picked && channels[picked].available) return picked;
  return defaultReplyChannel(channels);
}
