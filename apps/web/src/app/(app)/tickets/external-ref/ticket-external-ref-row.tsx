import { ArrowRightUpIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, type InfoSectionRow } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { TicketExternalRef } from './ticket-external-ref-query';

/** The "PSA Ticket" row of Ticket Details: a link when the integration stored one, else plain text. None without a reference. */
export function ticketExternalRefRows(externalRef: TicketExternalRef | null): InfoSectionRow[] {
  if (!externalRef) return [];
  const text = `${externalRef.system} #${externalRef.externalId}`;
  return [
    {
      id: 'psa-ticket',
      label: 'PSA Ticket',
      value: externalRef.url
        ? { type: 'custom', content: <PsaTicketLink text={text} url={externalRef.url} /> }
        : { text },
    },
  ];
}

/** The card's own link value (`InfoSection`), plus the arrow after the text, which that value has no place for. */
function PsaTicketLink({ text, url }: { text: string; url: string }) {
  return (
    <Button
      variant="link"
      size="compact"
      noPaddingX
      data-tone="primary"
      href={url}
      openInNewTab
      rightIcon={<ArrowRightUpIcon />}
      className="min-w-0"
    >
      <span className="truncate" title={text}>
        {text}
      </span>
    </Button>
  );
}
