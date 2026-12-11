'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import type { MouseEvent } from 'react';
import { navigatesCurrentWindow } from '@/lib/link-click';
import { routes } from '@/lib/routes';
import { stepsBackToAuditList } from '../../audit/lib/audit-event-fields';

/** The list the breadcrumb opens when no audit list is behind this page: the Logs page on its Audit log tab. */
const AUDIT_LIST_HREF = routes.logs.root({ tab: 'audit' });

/**
 * The history entries behind this one, as the Navigation API lists them (Chrome, Edge, Safari 16.4+), read
 * defensively as `use-safe-back.ts` does: null where the API is missing.
 */
function stepsBackToList(): number | null {
  if (typeof window === 'undefined') return null;
  const navigation = (
    window as unknown as {
      navigation?: {
        currentEntry?: { index: number } | null;
        entries?: () => { url: string | null }[];
      };
    }
  ).navigation;
  const current = navigation?.currentEntry;
  if (!current || typeof navigation.entries !== 'function') return null;
  return stepsBackToAuditList(navigation.entries(), current.index);
}

/**
 * Going back to the list keeps its filters, search and page (they are in its URL): when an audit list (Logs › Audit
 * log, a device's Activity, a recording's section) is behind this page in history (directly, or behind events opened
 * from a chain), the click goes back to that entry; otherwise the link opens Logs › Audit log. A click that opens a new
 * tab is left alone.
 */
function backToList(event: MouseEvent<HTMLAnchorElement>) {
  if (!navigatesCurrentWindow(event)) return;
  const steps = stepsBackToList();
  if (steps === null) return;
  event.preventDefault();
  window.history.go(-steps);
}

/**
 * "Audit log / <action>" over the event's title (brief 5.3). `current`: the action's name; `undefined` while the event
 * is read (a bar), `null` for a page with no event to name (not found, failed).
 */
export function AuditEventBreadcrumb({ current }: { current: string | null | undefined }) {
  const loading = useLoadingScope() || current === undefined;
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          {/* The lib's BreadcrumbLink draws a bar in a loading scope: this crumb is the page's own words, always real. */}
          <Link href={AUDIT_LIST_HREF} onClick={backToList} className="transition-colors hover:text-ods-text-primary">
            Audit log
          </Link>
        </BreadcrumbItem>
        {current !== null && (
          <>
            <BreadcrumbSeparator>/</BreadcrumbSeparator>
            <BreadcrumbItem className="min-w-0">
              {loading ? (
                <TextLineSkeleton type="h6" as="span" className="w-40" />
              ) : (
                <BreadcrumbPage className="truncate">{current}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
