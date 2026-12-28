'use client';

import { useAuthStore } from '@/app/(auth)/auth/stores';
import { usePermissionOrAdminGate } from '@/app/hooks/use-permission-gate';

export interface WebhooksAccess {
  /** May open the pages at all. `loading` until the session answers: neither a page nor a refusal is drawn. */
  view: 'loading' | 'allowed' | 'denied';
  /** May change webhooks and read their signing secrets. */
  manage: boolean;
}

/**
 * Who may see and change webhooks: View and Manage on Settings, what the API checks (owners and admins where roles are
 * off). A super user visiting another workspace may look, but the API refuses every change and the secret.
 */
export function useWebhooksAccess(): WebhooksAccess {
  const view = usePermissionOrAdminGate('SETTINGS_VIEW');
  const manage = usePermissionOrAdminGate('SETTINGS_MANAGE');
  const visiting = useAuthStore(state => state.user?.isSuperUser === true);
  return { view, manage: view === 'allowed' && manage === 'allowed' && !visiting };
}
