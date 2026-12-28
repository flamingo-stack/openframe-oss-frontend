import { presentationFor } from '@/lib/exhaustive-map';
import type { TicketEmail, TicketEmailReply, TicketEmailReplyUnavailableReason } from './ticket-email-query';

// Said on the email channel and on a refused send alike: the ticket closed, no address to answer, the mailbox's sign-in
// missing, no mailbox able to send.
export const TICKET_CLOSED_REPLY = 'The ticket is closed. Reopen it to reply.';
export const NO_RECIPIENT_REPLY = 'There is no email address to reply to.';
export const MAILBOX_CANNOT_SEND_REPLY =
  "Replies by email are off: nobody has signed in to reply from this ticket's mailbox.";
export const NO_MAILBOX_REPLY = 'No support mailbox can send this reply.';
export const MAILBOX_SETTINGS = 'Settings → Email to ticket';
/** No mailbox is connected at all: said by Reply by Email, and by `EmailUnavailable`, which links the settings. */
export const NO_MAILBOX_CONNECTED = `No support mailbox is connected. Connect one in ${MAILBOX_SETTINGS}.`;

const EMAIL_UNAVAILABLE: Record<TicketEmailReplyUnavailableReason, string> = {
  NO_MAILBOX: NO_MAILBOX_CONNECTED,
  MAILBOX_CANNOT_SEND: MAILBOX_CANNOT_SEND_REPLY,
  NO_RECIPIENT: NO_RECIPIENT_REPLY,
  TICKET_CLOSED: TICKET_CLOSED_REPLY,
};

/**
 * Several people use the ticket's device and none is suggested (D33): the reply needs a pick, and picking is not drawn
 * yet (plan Q-D3), so Reply by Email waits for it.
 */
const RECIPIENT_NOT_PICKED =
  'Several people use this device and none is the main user, so who gets the reply cannot be chosen here yet.';

export type ReplyChannel = 'email' | 'chat';

/** Where a reply by email goes: the mailbox only when there is a choice, the recipient only when it was a pick. */
export interface EmailReplyRoute {
  mailboxId?: string;
  to?: string;
}

/** What the composer offers and, for a channel it does not, why (contract part C, F64). */
export interface ReplyChannels {
  chat: { available: true } | { available: false; reason: string };
  /** `cc`: who gets a copy of the reply, the server's pick, only shown. */
  email: { available: true; route: EmailReplyRoute; cc: string[] } | { available: false; reason: string };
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
    return { available: false, reason: presentationFor(EMAIL_UNAVAILABLE, reason) ?? NO_MAILBOX_REPLY };
  }
  // No mailbox offered, or several and none suggested: not expected, said rather than sent from a mailbox nobody chose.
  const several = reply.mailboxes.length > 1;
  const mailbox = several ? reply.mailboxes.find(entry => entry.suggested) : reply.mailboxes[0];
  if (!mailbox) return { available: false, reason: NO_MAILBOX_REPLY };
  const route: EmailReplyRoute = several ? { mailboxId: mailbox.mailbox.id } : {};
  const { cc } = reply;
  if (reply.toOptions.length === 0) return { available: true, route, cc };
  const picked = reply.toOptions.find(option => option.suggested);
  return picked
    ? { available: true, route: { ...route, to: picked.address }, cc }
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

/** The route a send goes by while the composer is on email and email can reach the requester; null for chat. */
export function emailRouteOf(channels: ReplyChannels | null, channel: ReplyChannel): EmailReplyRoute | null {
  return channels && channel === 'email' && channels.email.available ? channels.email.route : null;
}
