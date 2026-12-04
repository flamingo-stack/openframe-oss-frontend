// What the page says about a reply by email (contract part C, Errors; T7 §6). The reasons a stored reply failed are
// the server's own sentences (`deliveryFailureReason`); a refusal's code gets one here, the server's message otherwise.
// The copy is working text until the PM's (Q18).

import { presentationFor } from '@/lib/exhaustive-map';
import { MAILBOX_CANNOT_SEND_REPLY, NO_MAILBOX_REPLY, NO_RECIPIENT_REPLY, TICKET_CLOSED_REPLY } from './reply-channels';
import { CHAT_NOT_AVAILABLE_REFUSAL, type EmailReplyDelivery } from './send-ticket-reply';

export interface ReplyToast {
  title: string;
  description: string;
  variant: 'success' | 'destructive' | 'default';
}

const REFUSAL_COPY = {
  EMAIL_REPLY_TICKET_CLOSED: TICKET_CLOSED_REPLY,
  EMAIL_REPLY_NOT_AVAILABLE: MAILBOX_CANNOT_SEND_REPLY,
  EMAIL_REPLY_NO_MAILBOX: NO_MAILBOX_REPLY,
  EMAIL_REPLY_MAILBOX_NOT_ALLOWED: 'This mailbox cannot send replies for this ticket.',
  EMAIL_REPLY_MAILBOX_REQUIRED: 'Choose the mailbox the reply leaves from.',
  EMAIL_REPLY_NO_RECIPIENT: NO_RECIPIENT_REPLY,
  EMAIL_REPLY_RECIPIENT_REQUIRED: 'Choose who gets the reply.',
  EMAIL_REPLY_RECIPIENT_NOT_ALLOWED: 'That address cannot get a reply on this ticket.',
  EMAIL_REPLY_TOO_LARGE: 'The email is larger than the mailbox can send (3 MB for Microsoft 365, 25 MB for Gmail).',
  [CHAT_NOT_AVAILABLE_REFUSAL]: 'Chat cannot reach the requester on this ticket. Reply by email if it is offered.',
  MAILBOX_NOT_FOUND: 'The mailbox no longer exists.',
  MAILBOX_REMOVED: 'The mailbox was disconnected.',
  TICKET_NOT_FOUND: 'This ticket no longer exists.',
} satisfies Record<string, string>;

type RefusalCode = keyof typeof REFUSAL_COPY;

/**
 * Known refusals about the reply or the ticket alone. Every other known refusal means the page's picture of the email
 * side is out of date, and it is read again.
 */
const REPLY_ONLY_REFUSALS = new Set<string>(['EMAIL_REPLY_TOO_LARGE', 'TICKET_NOT_FOUND'] satisfies RefusalCode[]);

export function refusalToast(code: string | undefined, message: string): ReplyToast {
  return {
    title: 'Reply not sent',
    description: presentationFor(REFUSAL_COPY, code) || message || 'Try again in a moment.',
    variant: 'destructive',
  };
}

export function refusalMakesSideStale(code: string | undefined): boolean {
  return code != null && presentationFor(REFUSAL_COPY, code) !== undefined && !REPLY_ONLY_REFUSALS.has(code);
}

/** What a stored reply's state says: nothing for a delivered one. */
export function deliveryToast(delivery: EmailReplyDelivery): ReplyToast | null {
  if (delivery.state === 'FAILED') {
    return {
      title: 'Reply by email was not delivered',
      description: delivery.failureReason ?? 'The reply could not be sent. Try again.',
      variant: 'destructive',
    };
  }
  if (delivery.state === 'SENDING') {
    return {
      title: 'Still sending',
      description: 'The mailbox has not confirmed the reply yet. Reload the ticket in a minute to see whether it went.',
      variant: 'default',
    };
  }
  return null;
}

/**
 * The request failed with no answer (the network, or the router's 25 seconds): the reply may still have gone out, so
 * the technician is told to look before sending again (T7 A8).
 */
export const UNKNOWN_OUTCOME_TOAST: ReplyToast = {
  title: 'The reply may have been sent',
  description: 'No answer came back. Reload the ticket before sending it again.',
  variant: 'destructive',
};
