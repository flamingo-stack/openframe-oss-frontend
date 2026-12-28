import type { InfoSectionRow } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { TicketExternalRef } from './ticket-external-ref-query';

/**
 * The "PSA Ticket" row of Ticket Details, none without a reference: a link that opens the PSA in a new tab when the
 * integration stored one (the card draws its arrow), else the same text with nothing to open.
 */
export function ticketExternalRefRows(externalRef: TicketExternalRef | null): InfoSectionRow[] {
  if (!externalRef) return [];
  const { system, externalId, url } = externalRef;
  return [
    {
      id: 'psa-ticket',
      label: 'PSA Ticket',
      value: { text: `${system} #${externalId}`, href: url ?? undefined, openInNewTab: true },
    },
  ];
}
