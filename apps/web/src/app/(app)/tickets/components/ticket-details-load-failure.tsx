'use client';

import { LoadError, NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';

/** The ticket page's frame (`TicketDetailsView`), its failed state's too. */
export const TICKET_PAGE_CLASS = 'h-[calc(100%)] px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

type TicketDetailsLoadFailureProps =
  { reason: 'missing' } | { reason: 'unreadable'; isOffline: boolean; onRetry: () => void };

/**
 * A ticket that could not be read, or is not there: the error under the page's title, so the header keeps its section
 * and crumb (CU-17tkuw6egnj). Back's way out is the tickets list.
 */
export function TicketDetailsLoadFailure(props: TicketDetailsLoadFailureProps) {
  return (
    <PageLoadFailure title="Ticket" listHref={routes.tickets.list} className={TICKET_PAGE_CLASS}>
      {props.reason === 'missing' ? (
        <NotFoundError message="Ticket not found" />
      ) : (
        <LoadError {...loadErrorProps(props.isOffline, "Couldn't load this ticket.", props.onRetry)} />
      )}
    </PageLoadFailure>
  );
}
