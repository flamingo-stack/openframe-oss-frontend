'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { InfoCircleIcon, Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import {
  LOADING_NOOP,
  PageLayout,
  SearchInput,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useEffect, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  linkAccountsViewQuery as LinkAccountsQueryType,
  linkAccountsViewQuery$data,
} from '@/__generated__/linkAccountsViewQuery.graphql';
import { EmptyState, useRetryKey } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { backToPageOrReplace, useSafeBack } from '@/app/hooks/use-safe-back';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { routes } from '@/lib/routes';
import { phoneTypeLabel } from '../../utils/profile-presentation';
import { DETAIL_CARD_CLASSES, DetailCell, RowDivider } from '../user-detail/detail-card';
import { JoinCandidates } from './join-candidates-table';
import { candidateSearch } from './join-presentation';
import { JoinProfilesModal } from './join-profiles-modal';
import { customersText, liveSystems } from './join-texts';

/**
 * `/users/link`: Link Accounts (CONTRACT.md 0.12 §1; Figma "IAM" 4.1, 4.4, 4.5), opened from a person's page: the
 * profile itself, the profiles at the same customers that may be the same person, and a search for one the hints
 * miss. Join Profiles on a row opens the join of the two.
 */
const linkAccountsViewQuery = graphql`
  query linkAccountsViewQuery($id: ID!) {
    profile(id: $id) {
      id
      displayName
      notAPerson
      email
      createdAt
      phones {
        number
        type
      }
      linkedAccounts {
        system
        state
      }
      customers {
        name
      }
    }
  }
`;

type Person = NonNullable<linkAccountsViewQuery$data['profile']>;

export const LINK_ACCOUNTS_TITLE = 'Link Accounts';

const PAGE_CLASSES = 'flex flex-col gap-[var(--spacing-system-l)]';
const SECTION_CLASSES = 'flex flex-col gap-[var(--spacing-system-s)]';

export function LinkAccountsView({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading the person">
      <PersonReader id={id} />
    </LoadingSuspense>
  );
}

function PersonReader({ id }: { id: string }) {
  const handleBack = useSafeBack(routes.users.details(id));
  if (useLoadingScope()) {
    return (
      <PageLayout
        title={LINK_ACCOUNTS_TITLE}
        subtitleRow="while-loading"
        backButton={{ label: 'Back', onClick: handleBack }}
        loading
      >
        <LinkAccountsBody id={id} person={null} onJoin={LOADING_NOOP} onNoSuggestions={LOADING_NOOP} />
      </PageLayout>
    );
  }
  return <PersonQuery id={id} />;
}

function PersonQuery({ id }: { id: string }) {
  const retryKey = useRetryKey();
  // Someone else's join can fold the very profile the page is of: the join that found it out marks the users changed.
  const changed = useListRefreshEpoch('directoryUsers');
  const { profile } = useLazyLoadQuery<LinkAccountsQueryType>(
    linkAccountsViewQuery,
    { id },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  return !profile || profile.notAPerson ? (
    <NoOneToJoin id={id} marked={!!profile} />
  ) : (
    <LinkAccountsPage id={id} person={profile} />
  );
}

/** The person is gone, or marked Not a person: neither is joined with anyone. */
function NoOneToJoin({ id, marked }: { id: string; marked: boolean }) {
  const handleBack = useSafeBack(routes.users.details(id));
  return (
    <PageLayout title={LINK_ACCOUNTS_TITLE} backButton={{ label: 'Back', onClick: handleBack }}>
      <EmptyState
        icon={<Link01Icon />}
        title={marked ? 'This profile is marked Not a person' : 'This person no longer exists'}
        description={marked ? 'Only a person can be joined with another profile.' : undefined}
      />
    </PageLayout>
  );
}

/** The page's own profile, so the technician compares the matches with it. Null while it is read. */
function ThisProfile({ person }: { person: Person | null }) {
  const phone = person?.phones[0];
  return (
    <section className={SECTION_CLASSES}>
      <h2 className="text-ods-text-secondary text-h5">This Profile</h2>
      <div className={DETAIL_CARD_CLASSES}>
        <DetailCell>
          <InfoCell
            label="Email"
            value={
              person?.email ? (
                <a href={`mailto:${person.email}`} className="text-ods-accent hover:underline">
                  {person.email}
                </a>
              ) : null
            }
          />
        </DetailCell>
        <DetailCell>
          <InfoCell label={phone ? phoneTypeLabel(phone.type) : 'Phone'} value={phone?.number} />
        </DetailCell>
        <RowDivider at="narrow" />
        <DetailCell>
          <InfoCell label="Linked Accounts" value={person ? liveSystems(person).join(', ') : null} />
        </DetailCell>
        <DetailCell>
          <InfoCell label="Created" value={person ? formatDateTime(parseInstant(person.createdAt)) : null} />
        </DetailCell>
      </div>
    </section>
  );
}

/** The API found no one like this person (4.4): the way on is the search below, and the page's own line says so too. */
function NoSuggestions({ onShown }: { onShown: (shown: boolean) => void }) {
  useEffect(() => {
    onShown(true);
    return () => onShown(false);
  }, [onShown]);
  return (
    <div className="flex items-center gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]">
      <InfoCircleIcon className="size-6 shrink-0 text-ods-text-secondary" />
      <p className="text-ods-text-primary text-h4">No suggestions. Search for a profile below.</p>
    </div>
  );
}

/** The page under its title. While the person is read the lists draw their loading rows, so nothing moves after. */
function LinkAccountsBody({
  id,
  person,
  onJoin,
  onNoSuggestions,
}: {
  id: string;
  /** Null while it is read. */
  person: Person | null;
  onJoin: (profileId: string) => void;
  /** Whether the API has no one to suggest, once it answers. */
  onNoSuggestions: (none: boolean) => void;
}) {
  const customer = customersText(person?.customers ?? []);
  return (
    <div className={PAGE_CLASSES}>
      <ThisProfile person={person} />
      <section className={SECTION_CLASSES}>
        <h2 className="break-words text-ods-text-primary text-h2">
          {customer ? `Found at ${customer}` : 'Found profiles'}
        </h2>
        <JoinCandidates
          personId={id}
          search={null}
          empty={<NoSuggestions onShown={onNoSuggestions} />}
          errorMessage="Couldn't read who else may be this person."
          onJoin={onJoin}
        />
      </section>
      <CandidateSearch personId={id} customer={customer} disabled={!person} onJoin={onJoin} />
    </div>
  );
}

function LinkAccountsPage({ id, person }: { id: string; person: Person }) {
  const router = useRouter();
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [noSuggestions, setNoSuggestions] = useState(false);
  // A folded id reads as the kept profile (CONTRACT.md 0.12 §1): the page acts on the id `profile` returned.
  const { id: personId, displayName: name } = person;
  const personHref = routes.users.details(personId);
  const handleBack = useSafeBack(personHref);
  useColumnParents([{ label: name, href: personHref }], { current: LINK_ACCOUNTS_TITLE });
  const customer = customersText(person.customers);
  const at = customer ? ` at ${customer}` : '';

  return (
    <PageLayout
      title={`${LINK_ACCOUNTS_TITLE} for ${name}`}
      subtitle={
        noSuggestions
          ? `If ${name} has a second profile${at}, pick it, and the two become one user.`
          : `${name} may have a second profile${at}. Pick it, and the two become one user.`
      }
      backButton={{ label: 'Back', onClick: handleBack }}
    >
      <LinkAccountsBody id={personId} person={person} onJoin={setJoiningId} onNoSuggestions={setNoSuggestions} />
      {joiningId && (
        <JoinProfilesModal
          firstId={personId}
          secondId={joiningId}
          onClose={() => setJoiningId(null)}
          // The page the technician came from, whichever of the two stayed: a folded id reads as the kept profile.
          onJoined={() => backToPageOrReplace(router, routes.users.details(id))}
        />
      )}
    </PageLayout>
  );
}

/** Someone the hints miss: a search from two characters among the people at the same customers (4.5). */
function CandidateSearch({
  personId,
  customer,
  disabled,
  onJoin,
}: {
  personId: string;
  customer: string | null;
  /** The person is still read: what is typed now would be lost. */
  disabled: boolean;
  onJoin: (profileId: string) => void;
}) {
  const [input, setInput] = useState('');
  const debounced = useDebounce(input, 300);
  // A new search re-suspends the table: deferred, it keeps the last answer until the next one lands.
  const search = useDeferredValue(candidateSearch(debounced));
  const tooShort = input.trim().length > 0 && !candidateSearch(input);
  return (
    <section className={SECTION_CLASSES}>
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <h2 className="break-words text-ods-text-primary text-h4">
          {customer ? `Someone else at ${customer}?` : 'Someone else?'}
        </h2>
        {/* The field is named by its placeholder: SearchInput forwards no aria-label. No phone in it, though the frame
            has one: `joinCandidates` does not search by phone yet. */}
        <SearchInput
          value={input}
          onChange={setInput}
          placeholder="Name or email"
          showDropdown={false}
          disabled={disabled}
        />
      </div>
      {tooShort && <p className="text-ods-text-secondary text-h6">Type two characters or more.</p>}
      {search && (
        <JoinCandidates
          personId={personId}
          search={search}
          empty={
            <p className="text-ods-text-secondary text-h6">{`No one ${customer ? `at ${customer} ` : ''}matches.`}</p>
          }
          errorMessage="Couldn't search for people."
          onJoin={onJoin}
        />
      )}
    </section>
  );
}
