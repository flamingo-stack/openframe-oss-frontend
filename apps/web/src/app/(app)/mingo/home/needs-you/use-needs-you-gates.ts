'use client';

import { useIncidentsGate } from '@/app/(app)/incidents/hooks/use-incidents-gate';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import { isSaasTenantMode } from '@/lib/app-mode';
import type { NeedsYouGates } from './needs-you-rows';

/**
 * Whether each "Needs you" source exists here, decided like the sidebar entry of the
 * module the row opens (`navigation-config.tsx`): new incidents on SaaS with
 * `insights`, escalated tickets on SaaS, approvals in every mode (the notifications they come
 * from exist in each), each for a person with View on its area.
 *
 * Tri-state on purpose: an unanswered flag is `'loading'`, which the card renders as its
 * loading state. It never stands in for `'off'` (a row missing for no reason) or `'on'`
 * (a request for a module the tenant may not have).
 */
export function useNeedsYouGates(): NeedsYouGates {
  const approvals = useFeatureWithView('on', 'MINGO_VIEW');
  const incidents = useIncidentsGate();
  const tickets = useFeatureWithView(isSaasTenantMode() ? 'on' : 'off', 'TICKETS_VIEW');

  return { approvals, incidents, tickets };
}
