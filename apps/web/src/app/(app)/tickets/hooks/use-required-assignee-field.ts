'use client';

import { getFullImageUrl } from '@/lib/image-url';
import { useAuthStore } from '@/stores';
import type { Dialog } from '../types/dialog.types';
import { withOption } from '../utils/with-option';
import { type AssigneeOptionsArgs, unlistedOption, useAssigneeOptions } from './use-assignee-options';

/** The ticket fields that name its assignee. */
export type TicketAssigneeFields = Pick<
  Dialog,
  'assignedTo' | 'assignedName' | 'assigneeImageUrl' | 'assigneeImageHash'
>;

/** A search handler turns the field's own filter off. */
const keepList = () => {};

/**
 * The Assigned field of the lib's Take Over and Reopen modals, which need an assignee to be confirmed and take neither
 * a disabled field nor a reason. Without View on Users and roles (RBAC) it lists whom the app can name without the people
 * list, the signed-in person and the ticket's own assignee. Both stay listed whatever is typed: the modals have no text of
 * their own for an empty list, so a colleague's name would answer "No options".
 */
export function useRequiredAssigneeField(
  ticket: TicketAssigneeFields | null | undefined,
  args: Omit<AssigneeOptionsArgs, 'known'>,
) {
  const signedIn = useAuthStore(state => state.user);
  const known =
    ticket?.assignedTo && ticket.assignedName
      ? {
          value: ticket.assignedTo,
          label: ticket.assignedName,
          imageUrl: getFullImageUrl(ticket.assigneeImageUrl, ticket.assigneeImageHash),
        }
      : null;
  const people = useAssigneeOptions({ ...args, known });

  if (people.selectedOptions) {
    const own = signedIn ? unlistedOption(signedIn.id, signedIn) : null;
    return {
      assigneeOptions: withOption(people.selectedOptions, own),
      assigneesLoading: false,
      onAssigneeSearchChange: keepList,
    };
  }
  return {
    assigneeOptions: people.options,
    assigneesLoading: people.isLoading,
    onAssigneeSearchChange: people.onSearchChange,
  };
}
