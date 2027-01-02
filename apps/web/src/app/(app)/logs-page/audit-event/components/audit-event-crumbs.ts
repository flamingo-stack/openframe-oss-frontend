import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';
import { isAuditListPage } from '../../audit/lib/audit-event-fields';

/** The list opened when no audit list is behind this page: the Logs page on its Audit log tab. */
export const AUDIT_LIST_HREF = routes.logs.root({ tab: 'audit' });

/**
 * The audit event page's levels (CU-17tkuw6e71m), for its `PageLayout`: "Logs / Audit log / <action>". The list is also
 * on a device, a recording and an incident, so an event opened there leads back there (`shownAt`).
 */
export const AUDIT_EVENT_LEVELS: readonly PageBreadcrumbParent[] = [
  { label: 'Audit log', href: AUDIT_LIST_HREF, shownAt: isAuditListPage },
];
