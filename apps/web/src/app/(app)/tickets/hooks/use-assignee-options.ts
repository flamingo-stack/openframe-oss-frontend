'use client';

import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql } from 'react-relay';
import type { useAssigneeOptionsQuery } from '@/__generated__/useAssigneeOptionsQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { nameWithoutAccess, type PeopleAccess, usePeopleAccess } from '@/app/hooks/use-people-access';
import { useUsersByIdWith } from '@/app/hooks/use-users-by-id';
import { toUserSummary, type UserSummary } from '@/graphql/users/user-summary-fields';
import { getFullImageUrl } from '@/lib/image-url';
import { rawIdOfType } from '@/lib/relay-id';
import { useAuthStore } from '@/stores';
import type { AutocompleteOption, AvatarOption } from './use-ticket-options';

const assigneeOptionsQuery = graphql`
  query useAssigneeOptionsQuery($search: String, $first: Int!, $list: Boolean!) {
    users(filter: { statuses: [ACTIVE] }, search: $search, first: $first) @include(if: $list) {
      edges {
        node {
          ...userSummaryFields_user
        }
      }
    }
  }
`;

/** One page of matches: a picker narrows by typing, it never scrolls the whole tenant. */
export const ASSIGNEE_OPTIONS_PAGE_SIZE = 50;
/**
 * A column header filter has no search box, so it lists the most the API pages at
 * once (`first` is capped at 100) — a searchable header filter needs a lib change.
 */
export const ASSIGNEE_FILTER_PAGE_SIZE = 100;

function toOption({ name, rawId, avatarUrl }: UserSummary): AvatarOption {
  return { label: name, value: rawId, imageUrl: avatarUrl };
}

type SignedInUser = ReturnType<typeof useAuthStore.getState>['user'];

/** A person as an option where the people list is refused: oneself by name, anyone else "Hidden". */
function unlistedOption(rawId: string, signedIn: SignedInUser): AvatarOption {
  const image = signedIn?.id === rawId ? signedIn.image : undefined;
  return {
    label: nameWithoutAccess(rawId, signedIn),
    value: rawId,
    imageUrl: getFullImageUrl(image?.imageUrl, image?.hash),
  };
}

/** Move the signed-in user to the top of an assignee option list (self-assign shortcut). */
export function sortSelfFirst<T extends AutocompleteOption>(options: T[], currentUserId: string | undefined): T[] {
  const idx = currentUserId ? options.findIndex(o => o.value === currentUserId) : -1;
  if (idx <= 0) return options;
  return [options[idx], ...options.slice(0, idx), ...options.slice(idx + 1)];
}

export interface AssigneeOptionsArgs {
  /**
   * Users already selected (raw or global ids): listed even when the page or the
   * search does not contain them, so a selection never loses its label. Asked for
   * apart from the page, so changing the selection does not ask for the page again.
   */
  selectedIds?: readonly (string | null | undefined)[];
  /**
   * A selected person the host can name itself, from the record it shows (a ticket's own assignee): their name in
   * `selectedOptions`, where the people list is refused.
   */
  known?: AvatarOption | null;
  enabled?: boolean;
  /** Puts the signed-in user first when the page contains them (self-assign shortcut). */
  selfFirst?: boolean;
  /**
   * What the signed-in person's row reads where the people list is refused, in an assignee field or in a filter: they
   * are the one person listed there. Without it nobody is.
   */
  ownRow?: 'Assign to me' | 'Me';
  pageSize?: number;
}

/**
 * ACTIVE users as assignee options, searched on the server. Deleted users are not
 * assignable; an existing assignment still renders, marked, via useUserStatusMap.
 * The value is the raw user id the ticket and worktime APIs take.
 *
 * Hand `onSearchChange` to the picker's search input. Never suspends or throws
 * (see useNonSuspendingQuery): the previous options stay on screen, with
 * `isLoading`, until the next answer lands, and a failed request leaves them.
 *
 * Without View on Users and roles (RBAC) the backend refuses the list (`refused`), so nothing is asked and `requires`
 * says why. The one person who can still be chosen is the signed-in one, `me`: a compact picker offers them in its own
 * menu (`CompactAssigneePicker`), a field lists them as its `ownRow`. Typing anyone else empties the field's list, which
 * then says `noOptionsText`; a person already stored is named from `selectedOptions` and can be cleared.
 */
export function useAssigneeOptions(args: AssigneeOptionsArgs = {}) {
  return useAssigneeOptionsWith(usePeopleAccess(), args);
}

/** `useAssigneeOptions` for a picker drawn many times over: its host reads the access to people once (the board). */
export function useAssigneeOptionsWith(
  { gate, requires }: PeopleAccess,
  {
    selectedIds = [],
    known = null,
    enabled = true,
    selfFirst = false,
    ownRow,
    pageSize = ASSIGNEE_OPTIONS_PAGE_SIZE,
  }: AssigneeOptionsArgs = {},
) {
  const currentUserId = useAuthStore(state => state.user?.id);
  // Only to name them where nobody can be read: a picker per card must not follow the whole user record.
  const signedIn = useAuthStore(state => (gate === 'denied' ? state.user : null));
  const [input, setInput] = useState('');
  const search = useDebounce(input, 300).trim();

  const page = useNonSuspendingQuery<useAssigneeOptionsQuery>(
    assigneeOptionsQuery,
    { search: search || null, first: pageSize, list: true },
    enabled && gate === 'allowed',
  );
  const selected = useUsersByIdWith(gate, enabled ? selectedIds : []);

  const pageOptions = (page.data.users?.edges ?? [])
    .map(({ node }) => toUserSummary(node))
    // The page was ACTIVE when it was fetched; a user deleted since (the delete
    // mutation updates the same record) is no longer assignable.
    .filter(user => !user.deleted)
    .map(toOption);
  const missing = [...selected.users.values()]
    .map(toOption)
    .filter(option => !pageOptions.some(o => o.value === option.value));
  const options = [...missing, ...pageOptions];

  if (gate === 'denied') {
    const me: AvatarOption | null = signedIn && { ...unlistedOption(signedIn.id, signedIn), rowLabel: ownRow };
    const typed = input.trim().toLowerCase();
    const listsMe = ownRow && me && [ownRow, me.label].some(name => name.toLowerCase().includes(typed));
    return {
      refused: true,
      me,
      options: listsMe ? [me] : [],
      isLoading: false,
      onSearchChange: setInput,
      requires,
      noOptionsText: requires.reason,
      selectedOptions: selectedIds
        .filter((id): id is string => !!id)
        .map(id => rawIdOfType('User', id))
        .map(id => (known?.value === id ? known : me?.value === id ? me : unlistedOption(id, signedIn))),
    };
  }

  return {
    refused: false,
    me: null,
    options: selfFirst ? sortSelfFirst(options, currentUserId) : options,
    isLoading: enabled && (gate === 'loading' || page.isLoading || selected.isLoading || input.trim() !== search),
    onSearchChange: setInput,
    requires,
    noOptionsText: undefined,
    selectedOptions: undefined,
  };
}
