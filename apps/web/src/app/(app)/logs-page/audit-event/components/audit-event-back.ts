'use client';

import { type ColumnBack, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import type { PushHref } from '@/app/components/manhattan-shell/crumb-click';
import { entryUrl, historyEntries, hrefOf } from '@/lib/history-entries';
import { navigatesCurrentWindow } from '@/lib/link-click';
import { routes } from '@/lib/routes';
import { stepsBackToAuditList } from '../../audit/lib/audit-event-fields';

/** The list opened when no audit list is behind this page: the Logs page on its Audit log tab. */
export const AUDIT_LIST_HREF = routes.logs.root({ tab: 'audit' });

/** How far back the list is in history (`historyEntries`): null where the Navigation API is missing. */
function stepsBackToList(): number | null {
  const history = historyEntries();
  return history ? stepsBackToAuditList(history.entries, history.index) : null;
}

/**
 * The "Audit log" crumb's click. When an audit list (Logs › Audit log, a device's Activity, a recording's section) is
 * behind this page in history (directly, or behind events opened from a chain), the click opens that entry's URL, so
 * its filters, search and page come back (they are in its URL); otherwise the link opens Logs › Audit log. Either way
 * it is a new entry, so the browser's Back returns to the event (CU-17tkuw6gtya), as for every crumb (`crumbClick`).
 * A click that opens a new tab is left alone.
 */
export function auditListClick(push: PushHref) {
  return (event: MouseEvent<HTMLAnchorElement>): void => {
    if (!navigatesCurrentWindow(event)) return;
    const history = historyEntries();
    const steps = history ? stepsBackToAuditList(history.entries, history.index) : null;
    const list = history && steps !== null ? entryUrl(history.entries[history.index - steps]?.url) : null;
    if (!list) return;
    event.preventDefault();
    push(hrefOf(list));
  };
}

/**
 * The audit event page's way back (CU-17tkuw6e71m), for its `PageLayout`: Back returns to the audit list behind it
 * (with its filters and page) or opens Logs › Audit log, and the header's breadcrumbs read
 * "Logs / Audit log / <action>", the "Audit log" crumb opening the same list (`auditListClick`).
 */
export function useAuditEventBack(): ColumnBack {
  const router = useRouter();
  useColumnParents([{ label: 'Audit log', href: AUDIT_LIST_HREF, onClick: auditListClick(href => router.push(href)) }]);
  return {
    label: 'Back',
    onClick: () => {
      const steps = stepsBackToList();
      if (steps === null) router.push(AUDIT_LIST_HREF);
      else window.history.go(-steps);
    },
  };
}
