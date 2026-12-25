'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type AutocompleteOption,
  SquareAvatar,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { newOwnerCandidatesQuery } from '@/__generated__/newOwnerCandidatesQuery.graphql';
import { noop, useRetryKey } from '@/app/components/shared';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { toGlobalId } from '@/lib/relay-id';
import { NewOwnerField } from './new-owner-field';

const newOwnerCandidatesQueryNode = graphql`
  query newOwnerCandidatesQuery($self: ID!, $search: String, $first: Int!) {
    others: users(filter: { statuses: [ACTIVE], excludeIds: [$self] }, first: 1) {
      filteredCount
    }
    candidates: users(filter: { statuses: [ACTIVE], excludeIds: [$self] }, search: $search, first: $first) {
      edges {
        node {
          id
          ...userSummaryFields_user
        }
      }
    }
  }
`;

const CANDIDATES_LIMIT = 20;
const NO_OPTIONS: AutocompleteOption[] = [];
const SUPPORT_EMAIL = 'support@flamingo.run';

interface NewOwnerCandidatesProps {
  currentUserId: string;
  organizationName: string;
  search: string;
  /** The deferred search lags the box: the options shown are the previous answer. */
  isSearching: boolean;
  onSearch: (search: string) => void;
  /** The picked user's node id, which `transferOwnership` takes. */
  value: string;
  /** The option it was picked from, so it keeps its name after the search moves on. */
  picked: AutocompleteOption | null;
  onChange: (option: AutocompleteOption | null) => void;
  disabled: boolean;
  /** Said instead of the picker when there is no candidate; left out, the two ways out of the account deletion. */
  onlyMemberText?: ReactNode;
}

/**
 * ACTIVE users other than the caller, searched on the server: DELETED users and
 * pending invitations can't receive the OWNER role.
 *
 * With no candidate at all (a sole-member workspace) the picker is replaced by
 * the two ways out — invite someone, or ask support to delete the workspace —
 * rather than a select nothing can be chosen from: a confirm that stays disabled
 * with no explanation is the dead end App Review reads as "no account deletion".
 */
export function NewOwnerCandidates(props: NewOwnerCandidatesProps) {
  return (
    <LoadingSuspense label="Loading the members">
      <NewOwnerCandidatesReader {...props} />
    </LoadingSuspense>
  );
}

/** In a loading scope (the boundary's fallback) it reads nothing: the field draws its own loading form. */
function NewOwnerCandidatesReader(props: NewOwnerCandidatesProps) {
  if (useLoadingScope()) {
    return <NewOwnerField options={NO_OPTIONS} value={null} onChange={noop} onSearch={props.onSearch} disabled />;
  }
  return <NewOwnerCandidatesQuery {...props} />;
}

function NewOwnerCandidatesQuery({
  currentUserId,
  organizationName,
  search,
  isSearching,
  onSearch,
  value,
  picked,
  onChange,
  disabled,
  onlyMemberText,
}: NewOwnerCandidatesProps) {
  const retryKey = useRetryKey();
  const { others, candidates } = useLazyLoadQuery<newOwnerCandidatesQuery>(
    newOwnerCandidatesQueryNode,
    { self: toGlobalId('User', currentUserId), search: search || null, first: CANDIDATES_LIMIT },
    // Deleting an account is open in a locked workspace too, and its owner must hand the workspace over first.
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );

  if (others.filteredCount === 0) {
    if (onlyMemberText) return <p className="text-ods-text-primary text-h4">{onlyMemberText}</p>;
    return (
      <p className="text-ods-text-primary text-h4">
        You&apos;re the only active member of {organizationName}, so there is no one to hand ownership to. Invite
        another member and make them the owner, or email{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
          {SUPPORT_EMAIL}
        </a>{' '}
        to delete the workspace together with your account.
      </p>
    );
  }

  const options: AutocompleteOption[] = candidates.edges.map(({ node }) => {
    const { name, avatarUrl } = toUserSummary(node);
    return {
      value: node.id,
      label: name,
      icon: <SquareAvatar src={avatarUrl} fallback={name} size="sm" variant="round" />,
    };
  });
  if (picked && !options.some(option => option.value === picked.value)) {
    options.unshift(picked);
  }

  return (
    <NewOwnerField
      options={options}
      value={value || null}
      onChange={id => onChange(options.find(option => option.value === id) ?? null)}
      onSearch={onSearch}
      loading={isSearching}
      disabled={disabled}
    />
  );
}
