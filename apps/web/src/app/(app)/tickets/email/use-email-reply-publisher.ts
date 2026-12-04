'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { ticketsQueryKeys } from '../utils/query-keys';
import type { EmailReplyRoute } from './reply-channels';
import { deliveryToast, refusalMakesSideStale, refusalToast, UNKNOWN_OUTCOME_TOAST } from './reply-errors';
import {
  asChatReplyRefusal,
  type EmailReplyRefusedError,
  isEmailReplyRefusal,
  sendTicketEmailReply,
} from './send-ticket-reply';

/**
 * Sends a composer message as a reply by email and says how it went: a refusal (nothing stored) throws again for the
 * chat to take the bubble back; a stored reply that failed, or is still sending, keeps its bubble and says so; a
 * request with no answer may have sent, so it says to look first. Whatever moved the email side reads it again. A chat
 * message refused because chat cannot reach the requester is said the same way (`chatSendFailure`).
 */
export function useEmailReplyPublisher() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const refreshSide = (ticketId: string) =>
    queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.email(ticketId) });
  const sayRefusal = (ticketId: string, refusal: EmailReplyRefusedError) => {
    toast(refusalToast(refusal.code, refusal.message));
    if (refusalMakesSideStale(refusal.code)) void refreshSide(ticketId);
  };

  const publishEmail = async (ticketId: string, route: EmailReplyRoute, text: string): Promise<boolean> => {
    try {
      const delivery = await sendTicketEmailReply(ticketId, text, route);
      const message = deliveryToast(delivery);
      if (message) {
        toast(message);
        void refreshSide(ticketId);
      }
      return true;
    } catch (error) {
      if (isEmailReplyRefusal(error)) {
        sayRefusal(ticketId, error);
        throw error;
      }
      toast(UNKNOWN_OUTCOME_TOAST);
      void refreshSide(ticketId);
      throw error;
    }
  };

  /** What a failed chat message on the ticket throws: a refusal, said and thrown as one; any other error as it came. */
  const chatSendFailure = (ticketId: string, error: unknown): unknown => {
    const failure = asChatReplyRefusal(error);
    if (isEmailReplyRefusal(failure)) sayRefusal(ticketId, failure);
    return failure;
  };

  return { publishEmail, chatSendFailure };
}
