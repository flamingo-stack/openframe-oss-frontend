'use client';

import { useAuthStore } from '@/app/(auth)/auth/stores';
import { useAdminGate } from '@/app/hooks/use-admin-gate';

export interface WebhooksAccess {
  /** May open the pages at all. `loading` until the session answers: neither a page nor a refusal is drawn. */
  view: 'loading' | 'allowed' | 'denied';
  /** May change webhooks and read their signing secrets. */
  manage: boolean;
}

/**
 * Who may see and change webhooks: owners and admins. A super user visiting another workspace may look, but the API
 * refuses every change and the secret. The one place that decides it, so a move to per-section permissions changes
 * this file alone.
 */
export function useWebhooksAccess(): WebhooksAccess {
  const gate = useAdminGate();
  const visiting = useAuthStore(state => state.user?.isSuperUser === true);
  if (gate === 'loading') return { view: 'loading', manage: false };
  if (gate === 'not-admin') return { view: 'denied', manage: false };
  return { view: 'allowed', manage: !visiting };
}
