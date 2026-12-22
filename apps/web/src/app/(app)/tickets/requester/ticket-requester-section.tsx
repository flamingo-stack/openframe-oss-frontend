'use client';

import { UserIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button, InfoSection } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { ChangeRequesterModal } from './change-requester-modal';
import type { PersonOption } from './requester-form';
import { otherOpenTickets, requesterName, requesterRows } from './requester-presentation';
import { useRequesterOpenTickets, useTicketRequester } from './use-ticket-requester';

/** How many other open tickets the section lists; past that it says how many more. */
const ALSO_OPEN_SHOWN = 5;

/** The loading form, drawn at a typical requester's height: the rows a person with an address and a phone has. */
const LOADING_ROWS = ['Name', 'Title', 'Email', 'Phone', 'How we know'].map(label => ({
  id: `requester-loading-${label}`,
  label,
  value: { text: '' },
}));

interface TicketRequesterSectionProps {
  ticketId: string;
  /**
   * The client identity gate: on draws the section and sends its reads. Off and unanswered draw nothing: the flag differs
   * between environments, and a section drawn before the answer would go again where it is off.
   */
  gate: FeatureFlagGate;
  /** Manage on Tickets (RBAC): unmet, Change Requester / Set Requester is drawn disabled with the reason. */
  requires: ActionRequirement;
}

/**
 * The ticket's Requester (prototype tab 8, F77, F78, F127): who raised it, how OpenFrame knows, how to reach them and
 * their other open tickets, with Open User and Change Requester. A ticket with none reads "Requester unknown"; its
 * device and customer stay in Ticket Details, as today. A removed contact shows the stored name and phone only.
 *
 * TODO(17tkuw6e7w3 open question #6, PM and design): built from the prototype (tabs 8 and 9), not from the older Figma
 * "openframe - users", until PM says whether that file is still valid.
 * TODO(17tkuw64b10 open question "The Source row and the Mingo note", PM): default kept, the How we know row yes, the
 * Mingo note no.
 */
export function TicketRequesterSection({ ticketId, gate, requires }: TicketRequesterSectionProps) {
  const enabled = gate === 'on';
  const requester = useTicketRequester(ticketId, { enabled });
  const person = requester.data?.requesterPerson ?? null;
  const personId = person?.profileId ?? null;
  const openTickets = useRequesterOpenTickets(personId, { enabled });
  const [changing, setChanging] = useState(false);

  if (!enabled) return null;

  if (requester.isError) {
    return (
      <section className="flex flex-col gap-[var(--spacing-system-xsf)]">
        <InfoSection
          title="Requester"
          rows={[{ id: 'requester-error', label: 'Requester', value: { text: "Couldn't load the requester" } }]}
        />
        <Button variant="outline" onClick={() => void requester.refetch()} className="self-start">
          Retry
        </Button>
      </section>
    );
  }

  const ticket = requester.data;
  const loading = requester.isLoading;
  // The ticket page says when the ticket itself is not found.
  if (!loading && !ticket) return null;
  const alsoOpen = openTickets.data
    ? otherOpenTickets(openTickets.data.tickets, openTickets.data.filteredCount, ticketId, ALSO_OPEN_SHOWN)
    : null;
  const current: PersonOption | null = personId
    ? { value: personId, label: requesterName(person), customers: [] }
    : null;

  return (
    <section className="flex flex-col gap-[var(--spacing-system-xsf)]" aria-label="Requester">
      <InfoSection
        title="Requester"
        loading={loading}
        rows={ticket && !loading ? requesterRows(ticket, alsoOpen) : LOADING_ROWS}
      />
      <div className="flex flex-wrap gap-[var(--spacing-system-xsf)]">
        {personId && (
          <Button variant="outline" href={routes.users.details(personId)} leftIcon={<UserIcon />}>
            Open User
          </Button>
        )}
        <RequirementTooltip requires={requires}>
          <Button variant="outline" disabled={loading || isUnmet(requires)} onClick={() => setChanging(true)}>
            {person ? 'Change Requester' : 'Set Requester'}
          </Button>
        </RequirementTooltip>
      </div>
      {changing && ticket && (
        <ChangeRequesterModal
          ticketId={ticketId}
          organizationId={ticket.organizationId}
          current={current}
          onClose={() => setChanging(false)}
        />
      )}
    </section>
  );
}
