/**
 * Filter groups set in the Filter Tickets modal. Search and tags are drawn beside the
 * button, so they are not counted: the badge is for what the page does not show.
 */
export function countModalFilters(filters: {
  organizationIds?: readonly string[];
  assigneeIds?: readonly string[];
  unreadOnly?: boolean;
  activity?: readonly string[];
  status?: readonly string[];
}): number {
  return [
    filters.organizationIds?.length,
    filters.assigneeIds?.length,
    filters.unreadOnly,
    filters.activity?.length,
    filters.status?.length,
  ].filter(Boolean).length;
}
