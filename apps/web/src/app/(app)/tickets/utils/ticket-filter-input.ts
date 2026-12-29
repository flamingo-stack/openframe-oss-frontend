import type { TicketActivityFilter, TicketType } from '../types/dialog.types';

/**
 * The tickets nobody has, as one more word among the ids of the Assignee filter (`?assigneeIds=unassigned`): the address,
 * the cache keys, the Filters counter and Reset carry that list already. Not an id: only `ticketFilterInput` and the
 * filter's own rows (`useAssigneeFilterOptions`) know it.
 */
export const UNASSIGNED = 'unassigned';

export interface TicketFilterParams {
  statusIds?: string[];
  organizationIds?: string[];
  deviceIds?: string[];
  requesterIds?: string[];
  /** Raw user ids, and `UNASSIGNED`. */
  assigneeIds?: string[];
  tagIds?: string[];
  unreadOnly?: boolean;
  activity?: TicketActivityFilter[];
  types?: TicketType[];
}

/**
 * The `TicketFilterInput` of every filtered ticket list and of "Archive Resolved", so that what is archived is what the
 * lane shows. Only the filters that narrow: an empty list or `false` sends no key, and a backend that does not know a
 * key yet refuses the whole request.
 */
export function ticketFilterInput(params: TicketFilterParams): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (params.statusIds?.length) {
    filter.statusIds = params.statusIds;
  }
  if (params.organizationIds?.length) {
    filter.organizationIds = params.organizationIds;
  }
  if (params.deviceIds?.length) {
    filter.deviceIds = params.deviceIds;
  }
  if (params.requesterIds?.length) {
    filter.requesterIds = params.requesterIds;
  }
  // The backend joins the two with OR: these people's tickets, and nobody's.
  const assigneeIds = params.assigneeIds?.filter(id => id !== UNASSIGNED);
  if (assigneeIds?.length) {
    filter.assigneeIds = assigneeIds;
  }
  if (params.assigneeIds?.includes(UNASSIGNED)) {
    filter.unassigned = true;
  }
  if (params.tagIds?.length) {
    filter.tagIds = params.tagIds;
  }
  if (params.unreadOnly) {
    filter.hasUnreadNotifications = true;
  }
  if (params.activity?.length) {
    filter.activity = params.activity;
  }
  if (params.types?.length) {
    filter.types = params.types;
  }
  return filter;
}
