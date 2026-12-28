'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { type PermissionGate, useAccessAnswered } from '@/app/hooks/use-permission-gate';

/**
 * What every page gate draws, and a page that gates its own tabs (Monitoring). Until `/me` answers, the page itself in a loading scope: its requests wait for the session
 * anyway (`lib/session-ready.ts`), and a page that opens something else (a tunnel, an access request) waits for the
 * scope. The scope is always rendered and only switched, so the page is not mounted again once allowed.
 *
 * Those waiting requests go out with the same answer that takes a refused page away. A query's refusal is then read by
 * nobody; a request sent by hand from an effect that toasts its failure is cancelled with the page
 * (`useRegistrationSecret`), or the toast covers the access message.
 */
export function PageGate({
  gate,
  refused,
  children,
}: {
  gate: PermissionGate;
  refused: ReactNode;
  children: ReactNode;
}) {
  const answered = useAccessAnswered();
  if (gate === 'denied') return refused;
  // loading-standard-ok(NOTHING_WHILE_LOADING): `/me` answered without what the page needs and only the `roles` flag is awaited: the session's requests go out now, and this person's would be refused and draw an error for a moment
  if (gate === 'loading' && answered) return null;
  return <LoadingWhen loading={gate === 'loading'}>{children}</LoadingWhen>;
}
