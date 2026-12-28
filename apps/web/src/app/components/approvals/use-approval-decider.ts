'use client';

import type { ChatApprovalOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useOptionalNotifications } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { mingoThreadStore } from '@/app/(app)/mingo/stores/mingo-thread-store';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { useApproveRequest } from '@/app/components/notifications/use-approve-request';
import { signedInName } from '@/lib/signed-in-person';
import { type ApprovalDecision, settleApprovalCaches } from './approval-decisions';
import { type ApprovalCard, decidedCard } from './approval-inbox';
import { APPROVAL_NOTIFICATIONS_QUERY_KEY } from './use-approval-sources';

export interface ApprovalDecider {
  /** Cards decided here, kept on screen with their decision until the page is left. */
  kept: Readonly<Record<string, ApprovalCard>>;
  /** The tile's Approve / Reject. Throws on failure, which is how the tile rolls its status back. */
  decide: (card: ApprovalCard, approve: boolean, options?: ChatApprovalOptions) => Promise<void>;
  /** The tile's ✓, also called by the tile after a decision succeeded. */
  complete: (card: ApprovalCard) => void;
}

/**
 * Deciding from the Needs approval page, through the same mutation (and the same toasts)
 * as the notification drawer, which makes the decision reach every other surface:
 * - this page and the sidebar badge: the mutation records it (`noteApprovalDecision`);
 * - the drawer: the request's notifications are completed, as the drawer's own decision
 *   completes its tile (the tile reports success through `complete`);
 * - the tickets board and the chat list: their caches drop the request
 *   (`settleApprovalCaches`);
 * - the Mingo chat: a thread the session holds flips its approval card, as the chat's own
 *   Approve does. The open chat's stream also says so; a thread not loaded reads it from
 *   its history when it opens.
 */
export function useApprovalDecider(): ApprovalDecider {
  const queryClient = useQueryClient();
  const approveRequest = useApproveRequest({ fromTile: true });
  const notifications = useOptionalNotifications();
  const user = useAuthStore(state => state.user);
  const [kept, setKept] = useState<Readonly<Record<string, ApprovalCard>>>({});

  const decide = async (card: ApprovalCard, approve: boolean, options?: ChatApprovalOptions) => {
    if (!(await approveRequest(card.approvalRequestId, approve, options))) throw new Error('approval request failed');
    const decision: ApprovalDecision = approve ? 'approved' : 'rejected';
    const resolvedByName = signedInName(user) || user?.email || null;
    settleApprovalCaches(queryClient, card.approvalRequestId);
    if (card.dialogId && mingoThreadStore.snapshotOf(card.dialogId).messages.length > 0) {
      mingoThreadStore.updateApprovalStatus(card.dialogId, card.approvalRequestId, decision, resolvedByName);
    }
    setKept(previous => ({ ...previous, [card.approvalRequestId]: decidedCard(card, decision, resolvedByName) }));
  };

  const complete = (card: ApprovalCard) => {
    if (!notifications) return;
    // The card's own notification may sit beyond the drawer's first page.
    const ids = new Set(card.notificationId ? [card.notificationId] : []);
    for (const notification of notifications.notifications) {
      if (!notification.read && notification.meta?.approvalRequestId === card.approvalRequestId) {
        ids.add(notification.id);
      }
    }
    for (const id of ids) notifications.markRead(id);
    void queryClient.invalidateQueries({ queryKey: APPROVAL_NOTIFICATIONS_QUERY_KEY });
  };

  return { kept, decide, complete };
}
