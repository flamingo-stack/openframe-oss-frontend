// Reply by Email (email-to-ticket, contract part C, `sendTicketReply`; T7): the ai-agent stores the reply, hands it to
// the mailbox and answers with the message in the state it reached. A refusal stores nothing (`userErrors`); a send the
// provider failed is stored and answered FAILED with its reason.

import {
  type ChatEmailEnvelope,
  MingoUserError,
  type MingoUserErrorList,
  type MingoUserErrors,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { isSendMessageRefusal } from '@/lib/chat-message-limit';
import { runCommand } from '../services/ticket-service';
import type { EmailReplyRoute } from './reply-channels';

const SEND_TICKET_REPLY_MUTATION = `
  mutation SendTicketReply($input: SendTicketReplyInput!) {
    sendTicketReply(input: $input) {
      message {
        id
        parts {
          ... on EmailData {
            deliveryState
            deliveryFailureReason
          }
        }
      }
      userErrors {
        field
        message
        code
      }
    }
  }
`;

type EmailDeliveryState = NonNullable<ChatEmailEnvelope['deliveryState']>;

/** The code of a chat message chat cannot deliver ({@link asChatReplyRefusal}). */
export const CHAT_NOT_AVAILABLE_REFUSAL = 'EMAIL_REPLY_CHAT_NOT_AVAILABLE';

/** Where the stored reply stands. SENDING: the mailbox took it but did not answer in time (T7 DV7). */
export interface EmailReplyDelivery {
  state: EmailDeliveryState;
  failureReason: string | null;
}

interface SendTicketReplyPayload extends MingoUserErrors {
  message: {
    id: string;
    parts: Array<{ deliveryState?: EmailDeliveryState | null; deliveryFailureReason?: string | null }>;
  } | null;
}

/** The server refused the reply before storing it: nothing was sent. */
export class EmailReplyRefusedError extends MingoUserError {
  constructor(errors: MingoUserErrorList) {
    super(errors);
    this.name = 'EmailReplyRefusedError';
  }
}

export function isEmailReplyRefusal(error: unknown): error is EmailReplyRefusedError {
  return error instanceof EmailReplyRefusedError;
}

/**
 * A message the server refused before storing anything: a reply refused by email (or a chat message chat cannot
 * deliver, {@link asChatReplyRefusal}), or a chat message whose input the ai-agent refused (over the 10,000-character
 * limit, `isSendMessageRefusal`). The chat takes its bubble back and the composer gets its draft back.
 */
export function isTicketSendRefusal(error: unknown): boolean {
  return isEmailReplyRefusal(error) || isSendMessageRefusal(error);
}

/**
 * A chat message on an email ticket that chat cannot reach is refused before it is stored (contract part C), under the
 * code a refused reply by email carries. It is returned as that refusal; any other error as it came.
 */
export function asChatReplyRefusal(error: unknown): unknown {
  return error instanceof MingoUserError && error.code === CHAT_NOT_AVAILABLE_REFUSAL
    ? new EmailReplyRefusedError(error.errors)
    : error;
}

/**
 * A composer send that puts the draft back (`false`) only for a refused message ({@link isTicketSendRefusal}), which
 * stored nothing. Every other failure keeps it out of the box: one with no answer may have sent it (the page says to
 * reload before sending again), and one the chat raised before sending (not connected yet) loses it, as every failed
 * send did before.
 */
export async function sendRestoringRefusedDraft(
  send: (text: string, options: { onSendFailed: (error: unknown) => void }) => Promise<boolean | void>,
  text: string,
): Promise<boolean> {
  let refused = false;
  await send(text, {
    onSendFailed: error => {
      refused = isTicketSendRefusal(error);
    },
  });
  return !refused;
}

function deliveryOf(payload: SendTicketReplyPayload): EmailReplyDelivery {
  const part = payload.message?.parts.find(entry => entry.deliveryState);
  return { state: part?.deliveryState ?? 'SENDING', failureReason: part?.deliveryFailureReason ?? null };
}

/** Sends a reply by email on the ticket; throws {@link EmailReplyRefusedError} on a refusal. */
export async function sendTicketEmailReply(
  ticketId: string,
  content: string,
  route: EmailReplyRoute,
): Promise<EmailReplyDelivery> {
  const input = { ticketId, channel: 'EMAIL', content, ...route };
  const payload = await runCommand<SendTicketReplyPayload>('sendTicketReply', SEND_TICKET_REPLY_MUTATION, input).catch(
    (error: unknown) => {
      // Every user error of a reply by email is a refusal.
      throw error instanceof MingoUserError ? new EmailReplyRefusedError(error.errors) : error;
    },
  );
  return deliveryOf(payload);
}
