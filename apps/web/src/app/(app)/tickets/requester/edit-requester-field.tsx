'use client';
'use no memo';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller } from 'react-hook-form';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { editRequesterFieldQuery as EditRequesterFieldQueryType } from '@/__generated__/editRequesterFieldQuery.graphql';
import { ContentErrorBoundary } from '@/app/components/shared';
import { loadErrorProps, queryState } from '@/lib/query-state';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import type { Ticket } from '../types/ticket.types';
import type { RequesterPick, TicketForm } from './requester-field';
import { savedRequester } from './requester-form';
import { RequesterPicker, RequesterPickerFailed, type RequesterPickerProps } from './requester-picker';
import { useTicketRequester } from './use-ticket-requester';

/** The customers the saved person is at. `personId`, not `profileId`: the edge refuses the latter. */
const editRequesterFieldQuery = graphql`
  query editRequesterFieldQuery($personId: ID!) {
    profile(id: $personId) {
      id
      customers {
        organizationId
      }
    }
  }
`;

interface MovedRequesterPickerProps extends RequesterPickerProps {
  personId: string;
}

function MovedRequesterQuery({ personId, ...picker }: MovedRequesterPickerProps) {
  const { profile } = useLazyLoadQuery<EditRequesterFieldQueryType>(
    editRequesterFieldQuery,
    { personId },
    { fetchPolicy: 'store-or-network' },
  );
  const isElsewhere =
    !!profile && !profile.customers.some(({ organizationId }) => organizationId === picker.organizationId);
  return <RequesterPicker {...picker} value={isElsewhere ? null : picker.value} />;
}

function MovedRequesterBody({ personId, ...picker }: MovedRequesterPickerProps) {
  if (useLoadingScope()) return <RequesterPicker {...picker} />;
  return <MovedRequesterQuery personId={personId} {...picker} />;
}

function MovedRequesterRead(props: MovedRequesterPickerProps) {
  return (
    <LoadingSuspense label="Loading the requester">
      <MovedRequesterBody {...props} />
    </LoadingSuspense>
  );
}

/**
 * The saved requester once the form's customer is another one. Nothing is sent about them: `updateTicket` itself clears
 * a requester it knows to be elsewhere and keeps anyone else, and the field shows that outcome before Save. A failed
 * read shows the person, as the backend keeps whom it cannot place.
 */
function MovedRequesterPicker(props: MovedRequesterPickerProps) {
  const { personId: _personId, ...picker } = props;
  return (
    <ContentErrorBoundary fallback={() => <RequesterPicker {...picker} />}>
      <MovedRequesterRead {...props} />
    </ContentErrorBoundary>
  );
}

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
  const { hasData, isLoading: isFirstRead, isOffline } = queryState(query, ticket ? 'open' : 'closed');
  // What an earlier page left in the cache is not shown as the ticket's requester: somebody may have changed it since.
  const isLoading = isFirstRead || (query.isFetching && !query.isFetchedAfterMount);
  const saved = savedRequester(query.data?.requesterPerson);
  const picker: RequesterPickerProps = {
    organizationId,
    value: requester.choice === undefined ? saved : requester.choice,
    onChange: requester.pick,
    error,
  };
  if (ticket && !hasData && !isLoading) {
    const failure = loadErrorProps(isOffline, "Couldn't load the requester.", () => void query.refetch());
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
