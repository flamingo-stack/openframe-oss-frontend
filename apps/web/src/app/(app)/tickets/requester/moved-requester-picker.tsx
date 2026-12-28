'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { movedRequesterPickerQuery as MovedRequesterPickerQueryType } from '@/__generated__/movedRequesterPickerQuery.graphql';
import { ContentErrorBoundary } from '@/app/components/shared';
import { RequesterPicker } from './requester-picker';
import type { RequesterPickerProps } from './requester-picker-props';

/** The customers the saved person is at. `personId`, not `profileId`: the edge refuses the latter. */
const movedRequesterPickerQuery = graphql`
  query movedRequesterPickerQuery($personId: ID!) {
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
  const { profile } = useLazyLoadQuery<MovedRequesterPickerQueryType>(
    movedRequesterPickerQuery,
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
export function MovedRequesterPicker(props: MovedRequesterPickerProps) {
  const { personId: _personId, ...picker } = props;
  return (
    <ContentErrorBoundary fallback={() => <RequesterPicker {...picker} />}>
      <MovedRequesterRead {...props} />
    </ContentErrorBoundary>
  );
}
