'use client';
'use no memo';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { loadErrorProps, queryState } from '@/lib/query-state';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import type { Ticket } from '../types/ticket.types';
import { MovedRequesterPicker } from './moved-requester-picker';
import type { RequesterPick, TicketForm } from './requester-field';
import { savedRequester } from './requester-form';
import { RequesterPicker } from './requester-picker';
import { RequesterPickerFailed } from './requester-picker-failed';
import type { RequesterPickerProps } from './requester-picker-props';
import { useTicketRequester } from './use-ticket-requester';

interface EditRequesterFieldProps {
  form: TicketForm;
  /** The customer the form holds now; the ticket's own is on `ticket`. */
  organizationId: string | null;
  requester: RequesterPick;
  /** The ticket being edited; undefined while the page reads it. */
  ticket: Ticket | undefined;
  /** The form was seeded from the ticket: a person picked before would be lost in the seeding. */
  ready: boolean;
}

function EditRequesterPicker({
  organizationId,
  requester,
  ticket,
  ready,
  error,
}: Omit<EditRequesterFieldProps, 'form'> & { error: string | undefined }) {
  const query = useTicketRequester(ticket?.id ?? '', { enabled: !!ticket, staleTime: 0 });
  const { isLoading: isFirstRead } = queryState(query, ticket ? 'open' : 'closed');
  // Only an answer of this visit counts: somebody may have changed the requester since an earlier page cached it.
  const [openedAt] = useState(() => Date.now());
  const isFresh = query.dataUpdatedAt >= openedAt;
  const isLoading = isFirstRead || (!isFresh && query.isFetching);
  const saved = savedRequester(isFresh ? query.data?.requesterPerson : null);
  const picker: RequesterPickerProps = {
    organizationId,
    value: requester.choice === undefined ? saved : requester.choice,
    onChange: requester.pick,
    error,
  };
  if (ticket && !isFresh && !isLoading) {
    const failure = loadErrorProps(query.isPaused, "Couldn't load the requester.", () => void query.refetch());
    return <RequesterPickerFailed {...picker} {...failure} />;
  }
  const personId = query.data?.requesterPerson?.profileId;
  const moved = !!organizationId && organizationId !== ticket?.organizationId;
  return (
    <LoadingWhen loading={!ready || isLoading}>
      {ready && moved && personId && requester.choice === undefined ? (
        <MovedRequesterPicker {...picker} personId={personId} />
      ) : (
        <RequesterPicker {...picker} />
      )}
    </LoadingWhen>
  );
}

/**
 * Edit Ticket's Requester (17tkuw6hrej, Figma 8.4, 8.6), a cell of the form's field grid: the ticket's requester until
 * another person or "No requester" is chosen. Only that choice is saved; the customer and the device stay as they are.
 * The requester is a read of its own (`useTicketRequester`), so where it fails the rest of the form still saves and
 * leaves the requester alone. Drawn, and read, only while the client identity gate is on.
 */
export function EditRequesterField({ form, ...picker }: EditRequesterFieldProps) {
  if (useClientIdentityGate() !== 'on') return null;
  return (
    <div className="min-w-0">
      <Controller
        name="requesterId"
        control={form.control}
        render={({ fieldState }) => <EditRequesterPicker {...picker} error={fieldState.error?.message} />}
      />
    </div>
  );
}
