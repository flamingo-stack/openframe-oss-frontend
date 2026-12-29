'use client';

import { useState } from 'react';
import { UNASSIGNED } from '../utils/ticket-filter-input';
import { ASSIGNEE_OPTIONS_PAGE_SIZE, useAssigneeOptions } from './use-assignee-options';
import type { AvatarOption } from './use-ticket-options';

const NOBODY: AvatarOption = { label: 'Unassigned', value: UNASSIGNED };

interface AssigneeFilterOptionsArgs {
  /** What the tickets are filtered by: user ids, and `UNASSIGNED`. */
  selectedIds?: readonly string[];
  enabled?: boolean;
  pageSize?: number;
}

/**
 * The rows of the tickets' Assignee filter, in the Filter Tickets window and in the ASSIGNEE header: the people of
 * `useAssigneeOptions`, and "Unassigned".
 *
 * Without View on Users and roles (RBAC) a colleague cannot be chosen, so the rows are "Me" and "Unassigned": what one
 * works on, and what one may take. Whoever can list the people is not offered it; the row is there only while a link
 * filters by it, to be read and cleared.
 */
export function useAssigneeFilterOptions({
  selectedIds = [],
  enabled = true,
  pageSize = ASSIGNEE_OPTIONS_PAGE_SIZE,
}: AssigneeFilterOptionsArgs) {
  const people = useAssigneeOptions({
    // The word is nobody's id: the people are not asked for it.
    selectedIds: selectedIds.filter(id => id !== UNASSIGNED),
    selfFirst: true,
    ownRow: 'Me',
    enabled,
    pageSize,
  });
  const [typed, setTyped] = useState('');

  const applied = selectedIds.includes(UNASSIGNED);
  const matches = NOBODY.label.toLowerCase().includes(typed.trim().toLowerCase());
  const nobody = (people.refused || applied) && matches ? [NOBODY] : [];

  return {
    // After "Me"; above a list of people, which can be a hundred rows long.
    options: people.refused ? [...people.options, ...nobody] : [...nobody, ...people.options],
    // Keeps the applied row's name while the typed text hides the row.
    selectedOptions: applied ? [...(people.selectedOptions ?? []), NOBODY] : people.selectedOptions,
    isLoading: people.isLoading,
    noOptionsText: people.noOptionsText,
    onSearchChange: (value: string) => {
      setTyped(value);
      people.onSearchChange(value);
    },
  };
}
