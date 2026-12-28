'use client';

import type { ChatApprovalOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback } from 'react';
import { ticketService } from '@/app/(app)/tickets/services';
import { approvalNeededText } from '@/app/components/approvals/approval-approvers';
import { useApprovalFailureToast, useIsRoleRefusal } from '@/app/components/approvals/use-approval-failure-toast';

/**
 * Approve or reject a Mingo tool-approval request. Toasts the outcome and returns whether it
 * succeeded so callers can decide their own follow-up (mark read, flip status, keep pending).
 *
 * `fromTile`: the lib's approval tile rolls back and toasts whatever its action throws. A role refusal is thrown to it in
 * the refusal's words, so it is said once: with who can approve, which the tile waits for.
 */
export function useApproveRequest({ fromTile = false }: { fromTile?: boolean } = {}) {
  const { toast } = useToast();
  const approvalFailureToast = useApprovalFailureToast();
  const isRoleRefusal = useIsRoleRefusal();

  return useCallback(
    async (approvalRequestId: string, approve: boolean, options?: ChatApprovalOptions): Promise<boolean> => {
      try {
        await ticketService.resolveApprovalRequest(approvalRequestId, approve, options);
      } catch (error) {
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
