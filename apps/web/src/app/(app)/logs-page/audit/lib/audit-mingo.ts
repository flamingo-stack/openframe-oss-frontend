import { recordLinkMarkdown } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { MingoQuickAction } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AuditOutcome } from '@/generated/schema-enums';
import { routes, TAB_IDS } from '@/lib/routes';

/**
 * An audit event as a record Mingo's messages name: `record://auditEvent/<eventId>`, the stored id the event page takes
 * as `?id=` (BE spec "Mingo tools that read the audit log", §4). A host-only type: the lib has no chip or card for it.
 */
export const AUDIT_EVENT_RECORD_TYPE = 'auditEvent';

/** What the dock's prompts read of the event on screen (`audit-event-mingo.ts` reads it off the page's query). */
export interface AuditEventMingoFacts {
  eventId: string;
  actionLabel: string;
  /** Null for an outcome this build does not know (a backend ahead of our schema): not taken as a failure. */
  outcome: AuditOutcome | null;
  /** Something the event started failed or was refused (the list's warning triangle). */
  hasFailures: boolean;
}

const [, AUDIT_TAB] = TAB_IDS.logs;

/** The audit log's pages: the Logs page's Audit log tab, and an event's page. */
export type AuditPage = 'log' | 'event';

/**
 * Which of them a URL is, whatever the audit log's gate says: the composer's prompts and the page a message is about
 * (`resolvePageContext`) both read it here.
 */
export function auditPageOf(pathname: string, tab: string | null): AuditPage | undefined {
  const path = pathname.replace(/\/$/, '');
  if (path === routes.logs.auditEventPath) return 'event';
  if (path === routes.logs.page && tab === AUDIT_TAB) return 'log';
  return undefined;
}

const action = (id: string, label: string, prompt: string): MingoQuickAction => ({
  id,
  label,
  prompt,
  variant: 'outline',
});

/** The Audit log tab's prompts (brief 5.7, "Prompts in the dock"): the questions people bring to the log. */
export const AUDIT_LOG_QUICK_ACTIONS: readonly MingoQuickAction[] = [
  action(
    'audit-who-changed',
    'Who changed this?',
    'Who changed this? Find the change in the audit log and tell me who made it, when, and what it changed.',
  ),
  action(
    'audit-failed-today',
    'What failed today?',
    'What failed today? List the audit events that failed or were refused today, who started each one, and why it failed.',
  ),
  action(
    'audit-mingo-actions',
    'What did Mingo do?',
    'What did Mingo do? List what Mingo did over the last 7 days from the audit log, and for whom.',
  ),
];

/** Before its event is read, the event page names it so. */
const UNREAD_EVENT_LABEL = 'this event';

/**
 * An event page's prompts (brief 5.7): Explain it; for a failed or refused event, or one that started something that
 * failed, why it failed; and where something it started failed, a retry there. Each prompt names the event as a record
 * link: the event is the message's current view too (`useTrackOpenView`), but not while it is read or once its chip's ×
 * took it out, and the chat's history keeps the link. `event`: the event the page read, null while it is read; its
 * prompts then are Explain alone.
 */
export function auditEventQuickActions(eventId: string, event: AuditEventMingoFacts | null): MingoQuickAction[] {
  const link = recordLinkMarkdown(
    { type: AUDIT_EVENT_RECORD_TYPE, id: eventId },
    event?.actionLabel.trim() || UNREAD_EVENT_LABEL,
  );
  const actions = [
    action(
      'audit-explain-event',
      'Explain this event',
      `Explain this audit event: ${link}. Who did it, to what, when, and how did it end?`,
    ),
  ];
  if (!event) return actions;
  const failed = event.outcome === AuditOutcome.FAILURE || event.outcome === AuditOutcome.REFUSED;
  if (failed || event.hasFailures) {
    actions.push(
      action(
        'audit-why-failed',
        'Why did it fail?',
        `Why did ${link} fail? Name each failed or refused step and its reason.`,
      ),
    );
  }
  if (event.hasFailures) {
    actions.push(
      action('audit-retry-failed', 'Retry on failed devices', `Retry ${link} on the devices where it failed.`),
    );
  }
  return actions;
}
