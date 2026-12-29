import type { PageRecord } from '@/app/hooks/use-is-record-missing';

/**
 * The records whose pages read "… not found" for a limited person (`RecordLoadError`), each with the field it is read
 * by. Only the ones whose failed read is an error: where the answer is `null` (a ticket, a software action, a group,
 * a mailbox) the page says it itself, to everyone.
 */
export const DEVICE_RECORD: PageRecord = { field: 'device', missing: 'Device not found' };

/** The customer's page and form, and the pages about one customer's records, which name the customer in an argument. */
export const CUSTOMER_RECORD: PageRecord = {
  field: ['organizationByOrganizationId', 'possibleDuplicates'],
  missing: 'Customer not found',
};

/** A finding or a grouped incident. */
export const INCIDENT_RECORD: PageRecord = { field: ['insight', 'insightGroup'], missing: 'Incident not found' };

export const SCHEDULE_RECORD: PageRecord = { field: 'scriptSchedule', missing: 'Schedule not found' };

export const MDM_PROFILE_RECORD: PageRecord = { field: 'mdmProfile', missing: 'Configuration profile not found' };
