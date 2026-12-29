'use client';

import type { ChatApprovalOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback } from 'react';
import { isStaleRememberPreview } from '@/app/(app)/mingo/memory/api/memory-chat-api';
import { ticketService } from '@/app/(app)/tickets/services';
import { approvalNeededText } from '@/app/components/approvals/approval-approvers';
import { useApprovalFailureToast, useIsRoleRefusal } from '@/app/components/approvals/use-approval-failure-toast';

/** A saved rule is approved with a conflict check that only the chat's card runs. */
const APPROVE_RULE_IN_CHAT = 'Open the chat to check this rule for conflicts and approve it there.';

/**
 * Approve or reject a Mingo tool-approval request. Toasts the outcome and returns whether it
 * succeeded so callers can decide their own follow-up (mark read, flip status, keep pending).
 *
 * `fromTile`: the lib's approval tile rolls back and toasts whatever its action throws. A role refusal and a
 * rule that has to be approved in the chat are thrown to it in their own words, so each is said once.
 */
export function useApproveRequest({ fromTile = false }: { fromTile?: boolean } = {}) {
  const { toast } = useToast();
  const approvalFailureToast = useApprovalFailureToast();
  const isRoleRefusal = useIsRoleRefusal();

  return useCallback(
    async (approvalRequestId: string, approve: boolean, options?: ChatApprovalOptions): Promise<boolean> => {
      try {
        await ticketService.resolveApprovalRequest(approvalRequestId, approve, options);
      } catch (cause) {
        const approveInChat = isStaleRememberPreview(cause);
        const error = approveInChat ? new Error(APPROVE_RULE_IN_CHAT, { cause }) : cause;
        if (fromTile && approveInChat) throw error;
        if (fromTile && isRoleRefusal(approve, error)) {
          throw new Error(await approvalNeededText(error), { cause: error });
        }
        const fallback = `Failed to ${approve ? 'approve' : 'reject'} request`;
        approvalFailureToast({ approve, error, title: 'Error', fallback });
        return false;
      }
      toast({
        title: approve ? 'Approved' : 'Rejected',
        description: `Request ${approve ? 'approved' : 'rejected'}.`,
        variant: 'success',
      });
      return true;
    },
    [fromTile, toast, approvalFailureToast, isRoleRefusal],
  );
}
