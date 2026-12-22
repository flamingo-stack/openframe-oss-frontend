'use client';

import type { MingoQuickAction } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import {
  AUDIT_LOG_QUICK_ACTIONS,
  type AuditEventMingoFacts,
  auditEventQuickActions,
  auditQuickActionPage,
} from './audit-mingo';

/**
 * The event the audit event page shows, for the dock beside it: the page reads it, the dock's prompts follow it. `event`
 * null: the page has no event for `eventId` (not found, or in the archive), so there is nothing to ask about.
 */
export interface AuditEventOnScreen {
  eventId: string;
  event: AuditEventMingoFacts | null;
}

interface AuditMingoStore {
  onScreen: AuditEventOnScreen | null;
  show: (onScreen: AuditEventOnScreen) => void;
  /** The page of `eventId` left: cleared unless a newer page already set its own. */
  leave: (eventId: string) => void;
}

const useAuditMingoStore = create<AuditMingoStore>()(set => ({
  onScreen: null,
  show: onScreen => set({ onScreen }),
  leave: eventId => set(state => (state.onScreen?.eventId === eventId ? { onScreen: null } : state)),
}));

/**
 * Called by the audit event page once it has read its event, or found none (`event` null): the dock offers that event's
 * prompts until the page leaves. `null` while the page reads it: nothing is set.
 */
export function useShowAuditEventToMingo(onScreen: AuditEventOnScreen | null): void {
  const show = useAuditMingoStore(s => s.show);
  const leave = useAuditMingoStore(s => s.leave);
  // The primitive fields, so a fresh object each render does not set it again.
  const eventId = onScreen?.eventId;
  const found = !!onScreen?.event;
  const actionLabel = onScreen?.event?.actionLabel ?? '';
  const outcome = onScreen?.event?.outcome ?? null;
  const hasFailures = onScreen?.event?.hasFailures ?? false;
  useEffect(() => {
    if (!eventId) return undefined;
    show({ eventId, event: found ? { eventId, actionLabel, outcome, hasFailures } : null });
    return () => leave(eventId);
  }, [eventId, found, actionLabel, outcome, hasFailures, show, leave]);
}

interface AuditQuickActions {
  /** The page's prompts; undefined off the audit log's pages, while the audit log is off, or for an event not found. */
  actions: readonly MingoQuickAction[] | undefined;
  /** An audit log page whose gate has not answered: the quick actions keep their loading form until it does. */
  loading: boolean;
}

/**
 * The Audit log tab's and an audit event page's composer prompts. `shown`: the composer draws its quick actions here (the
 * dock's `composerQuickActions`). On an event page they follow the event the page read (`useShowAuditEventToMingo`):
 * Explain while it is read, then the prompts its outcome calls for, and none when the page found no event.
 */
export function useAuditQuickActions(shown: boolean): AuditQuickActions {
  const pathname = usePathname();
  const params = useSearchParams();
  const gate = useAuditLogGate();
  const onScreen = useAuditMingoStore(s => s.onScreen);
  const page = shown && pathname ? auditQuickActionPage(pathname, params.get('tab')) : undefined;
  if (!page || gate === 'off') return { actions: undefined, loading: false };
  if (gate === 'loading') return { actions: undefined, loading: true };
  if (page === 'log') return { actions: AUDIT_LOG_QUICK_ACTIONS, loading: false };
  const eventId = params.get('id');
  if (!eventId) return { actions: undefined, loading: false };
  const read = onScreen?.eventId === eventId ? onScreen : null;
  if (read && !read.event) return { actions: undefined, loading: false };
  return { actions: auditEventQuickActions(eventId, read?.event ?? null), loading: false };
}
