import { InsightSeverity } from '@/generated/schema-enums';

/**
 * How long an acknowledgement can last, in minutes, as the Response times select offers it: the API takes 30 to
 * 10080 (seven days), or null for one that never runs out.
 */
export const ACK_LASTS_MINUTES: readonly (number | null)[] = [30, 60, 120, 240, 480, 1440, 4320, 10080, null];

const NEVER = 'never';
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

/** A select's value for a duration: a string, as Radix wants. */
export const ackLastsValue = (minutes: number | null): string => (minutes === null ? NEVER : String(minutes));

export const parseAckLastsValue = (value: string): number | null => (value === NEVER ? null : Number(value));

export function formatAckLasts(minutes: number | null): string {
  if (minutes === null) return 'No limit';
  if (minutes % MINUTES_PER_DAY === 0) {
    const days = minutes / MINUTES_PER_DAY;
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** The durations one severity's select offers: the usual ones, and the stored one when it is none of them. */
export function ackLastsOptions(current: number | null): (number | null)[] {
  if (ACK_LASTS_MINUTES.includes(current)) return [...ACK_LASTS_MINUTES];
  const known = ACK_LASTS_MINUTES.filter((minutes): minutes is number => minutes !== null);
  return [...[...known, current as number].sort((a, b) => a - b), null];
}

/** The least severe incident a ticket opens for, most severe first: from High means High and Critical. */
export const TICKET_FROM_SEVERITIES: readonly InsightSeverity[] = [
  InsightSeverity.CRITICAL,
  InsightSeverity.HIGH,
  InsightSeverity.MEDIUM,
  InsightSeverity.LOW,
  InsightSeverity.INFO,
];

/** What Create a ticket starts from when it is turned on. */
export const DEFAULT_TICKET_FROM: InsightSeverity = InsightSeverity.HIGH;

const TICKET_FROM_LINES: Record<InsightSeverity, string> = {
  CRITICAL: 'Critical incidents',
  HIGH: 'High and Critical incidents',
  MEDIUM: 'Medium, High and Critical incidents',
  LOW: 'every incident but Info',
  INFO: 'every incident',
};

/** Which incidents open a ticket by themselves, for the Tickets section's line. */
export function ticketFromLine(minSeverity: InsightSeverity): string {
  return TICKET_FROM_LINES[minSeverity];
}

export type IncidentSettingsSectionId = 'responseTimes' | 'tickets';

const SECTION_NAMES: Record<IncidentSettingsSectionId, string> = {
  responseTimes: 'response times',
  tickets: 'ticket settings',
};

const SECTION_TITLES: Record<IncidentSettingsSectionId, string> = {
  responseTimes: 'Response times',
  tickets: 'Tickets',
};

export const sectionName = (section: IncidentSettingsSectionId): string => SECTION_NAMES[section];

export const sectionTitle = (section: IncidentSettingsSectionId): string => SECTION_TITLES[section];

/** "Acme uses its own response times and the tenant defaults for tickets." */
export function sectionsLine(customer: string, own: Record<IncidentSettingsSectionId, boolean>): string {
  const sections = Object.keys(own) as IncidentSettingsSectionId[];
  const owned = sections.filter(section => own[section]).map(sectionName);
  const inherited = sections.filter(section => !own[section]).map(sectionName);
  if (inherited.length === 0) return `${customer} uses its own values in every section.`;
  if (owned.length === 0) return `${customer} uses the tenant defaults in every section.`;
  return `${customer} uses its own ${owned.join(' and ')} and the tenant defaults for ${inherited.join(' and ')}.`;
}
