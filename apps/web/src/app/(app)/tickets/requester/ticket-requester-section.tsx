'use client';

import { type ActionRequirement, Button, InfoSection } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { AddRequesterContact } from './add-requester-contact';
import { otherOpenTickets, requesterRows } from './requester-presentation';
import { useRequesterOpenTickets, useTicketRequester } from './use-ticket-requester';

/** How many other open tickets the section lists; past that it says how many more. */
const ALSO_OPEN_SHOWN = 5;

/** The loading form, drawn at a typical requester's height: the rows a person with an address and a phone has. */
const LOADING_ROWS = ['Name', 'Job Title', 'Email', 'Phone', 'How We Know'].map(label => ({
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
  /**
   * What Add Contact needs under "Requester unknown" (Figma 8.5): a ticket from email whose sender matched nobody. Null
   * on any other ticket (one from Fae with nobody signed in, 8.7), on one whose sender the directory knows (their address
   * is taken, so they are picked on Edit Ticket) and on an archived one, which takes no changes.
   */
  addContact: { senderAddress: string; requires: ActionRequirement } | null;
}

/**
 * The ticket's Requester (Figma 8.3, F77, F78, F127): who raised it, how to reach them, how we know them and their other
 * open tickets. The name opens the person's page, and the requester is changed on Edit Ticket. A ticket with none reads
 * "Requester unknown", with Add Contact where it came from an email; its device and customer stay in Ticket Details, as
 * today. A removed contact shows the stored name and phone only.
 */
export function TicketRequesterSection({ ticketId, gate, addContact }: TicketRequesterSectionProps) {
  const enabled = gate === 'on';
  const requester = useTicketRequester(ticketId, { enabled });
  const openTickets = useRequesterOpenTickets(requester.data?.requesterPerson?.profileId ?? null, { enabled });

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

  return (
    <section aria-label="Requester" className="flex flex-col gap-[var(--spacing-system-xsf)]">
      <InfoSection
        title="Requester"
        loading={loading}
        rows={ticket && !loading ? requesterRows(ticket, alsoOpen) : LOADING_ROWS}
      />
      {addContact && ticket && !ticket.requesterPerson && (
        <AddRequesterContact ticketId={ticketId} organizationId={ticket.organizationId} {...addContact} />
      )}
    </section>
  );
}
