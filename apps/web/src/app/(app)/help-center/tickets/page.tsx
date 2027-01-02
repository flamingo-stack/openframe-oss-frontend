'use client';

import { HelpCenterList } from '@flamingo-stack/openframe-frontend-core/components/tickets';
import { HELP_CENTER_LEVELS } from '../levels';

/**
 * Tickets / Help Center — `<HelpCenterList>` composes its own DevSectionPage
 * chrome (PageShell + PageLayout) + create form + ticket list, and identifies
 * the customer via the ChatRuntime.
 *
 * Its hooks already ride `embedAuthedFetch` but call bare
 * `/api/chat/agent/{find-ticket,ticket-action,list-engagements}`, which
 * `next.config.mjs` rewrites to the gateway's `/content/api/chat/agent/*`.
 * `formLayout="card"`: the "Open a new ticket" form as the app's form card
 * (Figma Help Center, Support Tickets), not the marketing contact form.
 */
export default function TicketsPage() {
  return (
    <HelpCenterList title="Support Tickets" shell={false} formLayout="card" breadcrumbs={HELP_CENTER_LEVELS.tickets} />
  );
}
