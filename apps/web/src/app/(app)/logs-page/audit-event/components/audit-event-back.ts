'use client';

import {
  type ColumnBack,
  type ColumnParent,
  useColumnParents,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useRouter } from 'next/navigation';
import type { MouseEvent } from 'react';
import { historyEntries } from '@/lib/history-entries';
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
 * The "Audit log" crumb's click. Going back to the list keeps its filters, search and page (they are in its URL): when
 * an audit list (Logs › Audit log, a device's Activity, a recording's section) is behind this page in history
 * (directly, or behind events opened from a chain), the click goes back to that entry; otherwise the link opens
 * Logs › Audit log. A click that opens a new tab is left alone.
 */
export function backToAuditListClick(event: MouseEvent<HTMLAnchorElement>): void {
  if (!navigatesCurrentWindow(event)) return;
  const steps = stepsBackToList();
  if (steps === null) return;
  event.preventDefault();
  window.history.go(-steps);
}

/** The event page's level in the header's breadcrumbs: "Logs / Audit log / <action>". */
const AUDIT_LOG_LEVEL: readonly ColumnParent[] = [
  { label: 'Audit log', href: AUDIT_LIST_HREF, onClick: backToAuditListClick },
];

/**
 * The audit event page's way back (CU-17tkuw6e71m), for its `PageLayout`: Back returns to the audit list behind it
 * (with its filters and page) or opens Logs › Audit log, and the header's breadcrumbs read
 * "Logs / Audit log / <action>", the "Audit log" crumb clicking the same way (`backToAuditListClick`).
 */
export function useAuditEventBack(): ColumnBack {
  const router = useRouter();
  useColumnParents(AUDIT_LOG_LEVEL);
  return {
    label: 'Back',
    onClick: () => {
      const steps = stepsBackToList();
      if (steps === null) router.push(AUDIT_LIST_HREF);
      else window.history.go(-steps);
    },
  };
}
