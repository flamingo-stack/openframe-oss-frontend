'use client';

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { showToast } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useAdminRoleGate } from '@/app/hooks/use-permission-gate';
import { APPROVAL_NEEDED_TEXT, approvalNeededText } from './approval-approvers';

/** Long enough to read the names and write one down. */
const NAMES_DURATION_MS = 10_000;

interface ApprovalFailure {
  approve: boolean;
  error: unknown;
  /** What this surface calls a failure, and says of one that brings no words of its own. */
  title: string;
  fallback: string;
  duration?: number;
}

/**
 * The backend refused the request without a reason: a `FORBIDDEN` that names no permission. A user error of the mutation
 * says its own reason, and a refusal that names a permission already reads as it (`nameRefusedPermissions`).
 */
function isUnexplainedRefusal(error: unknown): boolean {
  if (!(error instanceof Error) || error instanceof MingoUserError) return false;
  const { code, permission } = error as Error & { code?: unknown; permission?: unknown };
  return code === 'FORBIDDEN' && !permission;
}

/**
 * Whether an Approve was refused because of the person's own role. The backend lets a person approve only what their role
 * and customers allow in full (`ApprovalAccess`), so to them it is no failure: someone else has to approve, and the
 * request stays as it was.
 *
 * Not for the Owner and Admins, whose role allows every action: they are refused for another reason (a saved memory only
 * its requester approves), and keep the backend's words. With roles off nobody's words change.
 */
export function useIsRoleRefusal(): (approve: boolean, error: unknown) => boolean {
  const adminRole = useAdminRoleGate();
  return (approve, error) => approve && adminRole === 'denied' && isUnexplainedRefusal(error);
}

/**
 * Toasts an Approve or a Reject that did not go through, on every surface that decides a request. A refusal of the
 * person's role is said at once, and the same toast then names who can approve: `showToast`, since `useToast` takes no id.
 */
export function useApprovalFailureToast(): (failure: ApprovalFailure) => void {
  const { toast } = useToast();
  const isRoleRefusal = useIsRoleRefusal();
  return ({ approve, error, title, fallback, duration }) => {
    if (!isRoleRefusal(approve, error)) {
      const description = error instanceof Error ? error.message : fallback;
      toast({ title, description, variant: 'destructive', duration });
      return;
    }
    // The title of the lib's approval tile, so the refusal reads the same wherever it is said.
    const refusal = { title: 'Could not approve', variant: 'warning' } as const;
    const id = showToast({ ...refusal, description: APPROVAL_NEEDED_TEXT, duration });
    void approvalNeededText(error).then(description => {
      if (description === APPROVAL_NEEDED_TEXT) return;
      showToast({ ...refusal, id, description, duration: NAMES_DURATION_MS });
    });
  };
}
