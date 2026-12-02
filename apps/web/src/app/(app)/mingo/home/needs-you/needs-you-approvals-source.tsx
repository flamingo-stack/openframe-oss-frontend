'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import { composeApprovalInbox } from '@/app/components/approvals/approval-inbox';
import { useApprovalSources } from '@/app/components/approvals/use-approval-sources';
import { approvalRow, type NeedsYouRow, type ReportSource, type SourceReport } from './needs-you-rows';

/**
 * Pending approval requests, read the way the Needs approval page reads them
 * (`useApprovalSources`): the viewer's unread approval notifications, the Mingo chats
 * waiting on an approval (every admin's) and the Tech Required tickets waiting on one,
 * one row per request (`composeApprovalInbox`). So a request still shows when the viewer
 * has no notification for it (a super user, a read notification, one past the drawer's
 * first page), and the rows answer to the same requests the Approval requests count
 * (`usePendingApprovalCountState`) counts. The same query keys as the page and the sidebar
 * badge, so a decision anywhere, or a new request, refreshes all three.
 */
export function NeedsYouApprovalsSource({ onReport }: { onReport: ReportSource }) {
  const { sources, status } = useApprovalSources();

  // The boundary's retry for a failed read: stable, so a failure reported twice is the same report.
  const onRetry = status.error?.onRetry;
  const retryRef = useRef(onRetry);
  useLayoutEffect(() => {
    retryRef.current = onRetry;
  });
  const retry = useCallback(() => retryRef.current?.(), []);

  const rows = composeApprovalInbox(sources).cards.flatMap((card): NeedsYouRow[] => {
    const row = card.pending ? approvalRow(card.notification, sources.chatTitles) : null;
    return row ? [row] : [];
  });

  let report: SourceReport;
  if (status.isLoading) report = { status: 'loading' };
  // A failed source fails the category only when nothing else loaded a row: "All clear" over
  // a source that did not answer would be a claim the block has not earned.
  // `loadErrorProps` drops the retry exactly when the link is down.
  else if (status.error && rows.length === 0) report = { status: 'error', isOffline: !status.error.onRetry, retry };
  else report = { status: 'ready', rows };

  // Before paint: with the queries cached, a return to the page draws its rows, not the
  // card's loading form, for a frame. `sameReport` keeps an unchanged report from re-rendering the card.
  useLayoutEffect(() => {
    onReport('approvals', report);
  });

  return null;
}
