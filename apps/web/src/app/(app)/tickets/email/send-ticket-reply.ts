// Reply by Email (email-to-ticket, contract part C, `sendTicketReply`; T7): the ai-agent stores the reply, hands it to
// the mailbox and answers with the message in the state it reached. A refusal stores nothing (`userErrors`); a send the
// provider failed is stored and answered FAILED with its reason.

import { MingoUserError, throwOnUserErrors } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { apiClient } from '@/lib/api-client';
import { API_ENDPOINTS } from '../constants';
import { extractGraphQlData, type GraphQlResponse } from '../utils/graphql';
import type { EmailReplyRoute } from './reply-channels';

export const SEND_TICKET_REPLY_MUTATION = `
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

export type EmailDeliveryState = 'SENDING' | 'DELIVERED' | 'FAILED';

/** Where the stored reply stands. SENDING: the mailbox took it but did not answer in time (T7 DV7). */
export interface EmailReplyDelivery {
  state: EmailDeliveryState;
  failureReason: string | null;
}

interface SendTicketReplyPayload {
  message: {
    id: string;
    parts: Array<{ deliveryState?: EmailDeliveryState | null; deliveryFailureReason?: string | null }>;
  } | null;
  userErrors: Array<{ field?: string[] | null; message: string; code?: string | null }>;
}

/** The server refused the reply before storing it: nothing was sent, and the composer takes the bubble back. */
export class EmailReplyRefused extends MingoUserError {}

export function isEmailReplyRefusal(error: unknown): error is EmailReplyRefused {
  return error instanceof EmailReplyRefused;
}

function deliveryOf(payload: SendTicketReplyPayload): EmailReplyDelivery {
  const part = payload.message?.parts.find(entry => entry.deliveryState);
  return { state: part?.deliveryState ?? 'SENDING', failureReason: part?.deliveryFailureReason ?? null };
}

/** Sends a reply by email on the ticket; throws {@link EmailReplyRefused} on a refusal. */
export async function sendTicketEmailReply(
  ticketId: string,
  content: string,
  route: EmailReplyRoute,
): Promise<EmailReplyDelivery> {
  const input = { ticketId, channel: 'EMAIL', content, ...route };
  const response = await apiClient.post<GraphQlResponse<{ sendTicketReply: SendTicketReplyPayload }>>(
    API_ENDPOINTS.GRAPHQL,
    { query: SEND_TICKET_REPLY_MUTATION, variables: { input } },
  );
  const payload = extractGraphQlData(response).sendTicketReply;
  try {
    throwOnUserErrors(payload);
  } catch (error) {
    if (error instanceof MingoUserError) throw new EmailReplyRefused(error.errors);
    throw error;
  }
  return deliveryOf(payload);
}
