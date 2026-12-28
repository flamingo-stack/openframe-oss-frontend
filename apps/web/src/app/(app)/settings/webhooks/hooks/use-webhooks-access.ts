'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { usePermissionOrAdminGate } from '@/app/hooks/use-permission-gate';

export interface WebhooksAccess {
  /** May open the pages at all. `loading` until the session answers: neither a page nor a refusal is drawn. */
  view: 'loading' | 'allowed' | 'denied';
  /** May change webhooks and read their signing secrets: the actions are drawn at all. */
  manage: boolean;
  /** What those actions need besides: unmet for a person limited to some customers, they are disabled with the reason. */
  requires: ActionRequirement;
}

/**
 * Who may see and change webhooks: View and Manage on Settings, what the API checks (owners and admins where roles are
 * off). A super user visiting another workspace may look, but the API refuses every change and the secret. A webhook
 * gets the events of every customer, so a person limited to some of them may look too, and change none.
 */
export function useWebhooksAccess(): WebhooksAccess {
  const view = usePermissionOrAdminGate('SETTINGS_VIEW');
  const manage = usePermissionOrAdminGate('SETTINGS_MANAGE');
  const visiting = useAuthStore(state => state.user?.isSuperUser === true);
  const requires = useEveryCustomerRequirement('SETTINGS_MANAGE');
  return { view, manage: view === 'allowed' && manage === 'allowed' && !visiting, requires };
}
