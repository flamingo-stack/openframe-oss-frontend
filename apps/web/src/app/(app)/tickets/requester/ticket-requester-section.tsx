'use client';

import { UserIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, InfoSection } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { routes } from '@/lib/routes';
import { ChangeRequesterModal } from './change-requester-modal';
import { otherOpenTickets, requesterName, requesterRows } from './requester-presentation';
import type { PersonOption } from './use-person-options';
import { useRequesterOpenTickets, useTicketRequester } from './use-ticket-requester';

/** How many other open tickets the section lists; past that it says how many more. */
const ALSO_OPEN_SHOWN = 5;

interface TicketRequesterSectionProps {
  ticketId: string;
  /** The client identity gate is on: the section is drawn and its reads are sent. */
  enabled: boolean;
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
export function TicketRequesterSection({ ticketId, enabled }: TicketRequesterSectionProps) {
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
        rows={ticket ? requesterRows(ticket, alsoOpen) : [{ id: 'requester-name', label: 'Name', value: { text: '' } }]}
      />
      <div className="flex flex-wrap gap-[var(--spacing-system-xsf)]">
        {personId && (
          <Button variant="outline" href={routes.users.details(personId)} leftIcon={<UserIcon />}>
            Open User
          </Button>
        )}
        <Button variant="outline" disabled={loading} onClick={() => setChanging(true)}>
          {person ? 'Change Requester' : 'Set Requester'}
        </Button>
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
