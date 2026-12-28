import type { PersonOption } from './requester-form';

export const REQUESTER_LABEL = 'Requester (optional)';

export interface RequesterPickerProps {
  /** The ticket's customer: the picker searches its people. Null searches everyone (a ticket with no customer, A7). */
  organizationId: string | null;
  /** The person picked, with the label it was picked by: kept when a search moves it off the list. */
  value: PersonOption | null;
  onChange: (person: PersonOption | null) => void;
  error?: string;
}

export function requesterPlaceholder(organizationId: string | null): string {
  return organizationId ? 'Search people at this customer' : 'Search people';
}
