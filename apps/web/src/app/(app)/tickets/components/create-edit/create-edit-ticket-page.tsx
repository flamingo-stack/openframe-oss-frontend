'use client';

import { useLeavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { recordLevels } from '@/app/components/shared/record-levels';
import { routes, TICKET_PREFILL_KEYS, type TicketPrefill } from '@/lib/routes';
import { useCreateTicketForm } from '../../hooks/use-create-ticket-form';
import { UNTITLED_TICKET } from '../../utils/untitled-ticket';
import { TicketFormFields } from './ticket-form-fields';

export function CreateEditTicketPage() {
  const searchParams = useSearchParams();
  const ticketId = searchParams.get('edit');

  // Create-mode starting values (see `routes.tickets.new`). Read once: the form
  // seeds its defaults from this on mount and owns the values from then on.
  const prefill = useMemo<TicketPrefill | undefined>(() => {
    if (ticketId) return undefined;
    const values: TicketPrefill = {};
    for (const key of TICKET_PREFILL_KEYS) values[key] = searchParams.get(key) ?? undefined;
    return Object.values(values).some(Boolean) ? values : undefined;
  }, [ticketId, searchParams]);

  const {
    form,
    ticket,
    isEditMode,
    isLoadingTicket,
    ticketLoaded,
    isLoadingIncidentDevices,
    isLoadingAccess,
    isSubmitting,
    handleSave,
    tempAttachments,
    isFaeForm,
  } = useCreateTicketForm({
    ticketId,
    prefill,
  });

  const backToTicket = useLeavePage(routes.tickets.dialog(ticketId ?? ''));
  const backToTickets = useLeavePage(routes.tickets.list);
  const cancel = isEditMode && ticketId ? backToTicket : backToTickets;

  const actions = useMemo(
    () => [
      {
        label: 'Cancel',
        onClick: cancel,
        variant: 'outline' as const,
        disabled: isSubmitting,
        // Desktop leaves by the header's breadcrumbs; the explicit Cancel button
        // is only needed in the mobile/tablet bottom action bar.
        showOnlyMobile: true,
      },
      {
        label: isEditMode ? 'Save Changes' : 'Save Ticket',
        onClick: handleSave,
        variant: 'accent' as const,
        // `ticketLoaded`, not `isLoadingTicket`: a paused query reports not-loading
        // with no data, which would let Save write a blank form over the ticket.
        disabled: isSubmitting || (isEditMode && !ticketLoaded) || isLoadingIncidentDevices || isLoadingAccess,
        loading: isSubmitting,
      },
    ],
    [cancel, handleSave, isSubmitting, ticketLoaded, isEditMode, isLoadingIncidentDevices, isLoadingAccess],
  );

  return (
    <PageLayout
      title={isEditMode ? 'Edit Ticket' : 'New Ticket'}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      breadcrumbs={recordLevels(
        ticketId ? routes.tickets.dialog(ticketId) : null,
        ticket && { name: ticket.title || UNTITLED_TICKET },
        isLoadingTicket,
      )}
      actions={actions}
      actionsVariant="primary-buttons"
    >
      {/* Editing: while the ticket loads the fields draw themselves in a loading scope, each its own skeleton. */}
      <LoadingWhen loading={isEditMode && isLoadingTicket}>
        <TicketFormFields
          form={form}
          ticket={ticket}
          prefill={prefill}
          tempAttachments={tempAttachments}
          isFaeForm={isFaeForm}
          isEditMode={isEditMode}
          ticketLoaded={ticketLoaded}
        />
      </LoadingWhen>
    </PageLayout>
  );
}
