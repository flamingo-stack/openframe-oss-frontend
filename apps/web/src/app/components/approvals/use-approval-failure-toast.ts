'use client';

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ToastOptions } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useAdminRoleGate } from '@/app/hooks/use-permission-gate';

/** The frontend spec's words for an Approve the person's own role does not cover. */
export const APPROVAL_NEEDED_TEXT = 'Approval needed from someone whose role allows all actions in this request';

interface ApprovalFailure {
  approve: boolean;
  error: unknown;
  /** What this surface calls a failure, and says of one that brings no words of its own. */
  title: string;
  fallback: string;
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

/** The toast of an Approve or a Reject that did not go through, on every surface that decides a request. */
export function useApprovalFailureToast(): (failure: ApprovalFailure) => ToastOptions {
  const isRoleRefusal = useIsRoleRefusal();
  return ({ approve, error, title, fallback }) => {
    if (isRoleRefusal(approve, error)) {
      // The title of the lib's approval tile, so the refusal reads the same wherever it is said.
      return { title: 'Could not approve', description: APPROVAL_NEEDED_TEXT, variant: 'warning' };
    }
    return { title, description: error instanceof Error ? error.message : fallback, variant: 'destructive' };
  };
}
