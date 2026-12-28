'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Autocomplete, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useDeferredValue, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { requesterPickerQuery as RequesterPickerQueryType } from '@/__generated__/requesterPickerQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { toPersonOption } from './person-option';
import type { PersonOption } from './requester-form';
import { RequesterPickedOnly } from './requester-picked-only';
import { RequesterPickerFailed } from './requester-picker-failed';
import { REQUESTER_LABEL, type RequesterPickerProps, requesterPlaceholder } from './requester-picker-props';

/** How many people one search offers; a longer list is narrowed by typing. */
const PERSON_OPTIONS_LIMIT = 20;

/**
 * The people a requester may be (A7, A8): the Users list of the ticket's customer, or of every customer while the
 * ticket has none. `profiles` leaves out deprovisioned profiles and accounts marked Not a person, which is the backend's
 * default for who the picker offers.
 *
 * TODO(17tkuw64b10 open question "Who the picker offers", PM): default kept, everyone in the list but Deprovisioned
 * profiles and accounts marked Not a person.
 */
const requesterPickerQuery = graphql`
  query requesterPickerQuery($organizationId: ID, $search: String, $first: Int!) {
    profiles(organizationId: $organizationId, search: $search, first: $first) {
      edges {
        node {
          id
          ...personOption_person
        }
      }
    }
  }
`;

/** The list's way back to no requester (Figma 8.6): the first option while nothing is typed. */
const NO_REQUESTER: PersonOption = {
  value: 'no-requester',
  label: 'No requester',
  description: 'The ticket stays without a requester.',
  customers: [],
};

function PersonOptions({ organizationId, value, onChange, error }: RequesterPickerProps) {
  const retryKey = useRetryKey();
  const [input, setInput] = useState('');
  const debounced = useDebounce(input.trim(), 300);
  // A new search re-suspends the query: deferred, the open list keeps the last answer until the next one lands.
  const search = useDeferredValue(debounced);
  const { profiles } = useLazyLoadQuery<RequesterPickerQueryType>(
    requesterPickerQuery,
    { organizationId, search: search || null, first: PERSON_OPTIONS_LIMIT },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const people = profiles.edges.map(({ node }) => toPersonOption(node));
  const choose = (next: string | null) => {
    if (!next || next === NO_REQUESTER.value) {
      onChange(null);
      return;
    }
    const person = people.find(({ value: id }) => id === next);
    if (person) onChange(person);
  };

  return (
    <Autocomplete
      label={REQUESTER_LABEL}
      labelVariant="large"
      options={input.trim() ? people : [NO_REQUESTER, ...people]}
      selectedOptions={value ? [value] : undefined}
      value={value?.value ?? null}
      onChange={choose}
      onSearchChange={setInput}
      loading={input.trim() !== search}
      placeholder={requesterPlaceholder(organizationId)}
      noOptionsText={organizationId ? 'Nobody at this customer matches.' : 'Nobody matches.'}
      showClearAll={false}
      error={error}
      invalid={!!error}
    />
  );
}

/** In a loading scope (its boundary's fallback, or the page's) the field draws its picked-only form and reads nothing. */
function PickerBody(props: RequesterPickerProps) {
  if (useLoadingScope()) return <RequesterPickedOnly {...props} />;
  return <PersonOptions {...props} />;
}

function PickerList(props: RequesterPickerProps) {
  return (
    <LoadingSuspense label="Loading people">
      <PickerBody {...props} />
    </LoadingSuspense>
  );
}

/**
 * One of the people of the ticket's customer, searched by name, address or alias, or "No requester" (Figma 8.6). The
 * list is read under its own boundary, so a failed read costs this field, not the form.
 */
export function RequesterPicker(props: RequesterPickerProps) {
  return (
    <ContentErrorBoundary
      fallback={retry => (
        <RequesterPickerFailed {...props} message="Couldn't read the people of this customer." onRetry={retry} />
      )}
    >
      <PickerList {...props} />
    </ContentErrorBoundary>
  );
}
