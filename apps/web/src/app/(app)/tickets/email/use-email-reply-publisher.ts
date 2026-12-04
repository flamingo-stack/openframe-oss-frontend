'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { ticketsQueryKeys } from '../utils/query-keys';
import type { EmailReplyRoute } from './reply-channels';
import { deliveryToast, refusalMakesSideStale, refusalToast, UNKNOWN_OUTCOME_TOAST } from './reply-errors';
import { isEmailReplyRefusal, sendTicketEmailReply } from './send-ticket-reply';

/** A reply by email the composer is about to send: the ticket and the route the email side decided. */
export interface EmailReplyTarget extends EmailReplyRoute {
  ticketId: string;
}

/**
 * Sends a composer message as a reply by email and says how it went: a refusal (nothing stored) throws again for the
 * chat to take the bubble back; a stored reply that failed, or is still sending, keeps its bubble and says so; a
 * request with no answer may have sent, so it says to look first. Whatever moved the email side reads it again.
 */
export function useEmailReplyPublisher() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return async (target: EmailReplyTarget, text: string): Promise<boolean> => {
    const { ticketId, ...route } = target;
    const refreshSide = () => queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.email(ticketId) });
    try {
      const delivery = await sendTicketEmailReply(ticketId, text, route);
      const message = deliveryToast(delivery);
      if (message) {
        toast(message);
        void refreshSide();
      }
      return true;
    } catch (error) {
      if (isEmailReplyRefusal(error)) {
        toast(refusalToast(error.code, error.message));
        if (refusalMakesSideStale(error.code)) void refreshSide();
        throw error;
      }
      toast(UNKNOWN_OUTCOME_TOAST);
      void refreshSide();
      throw error;
    }
  };
}
