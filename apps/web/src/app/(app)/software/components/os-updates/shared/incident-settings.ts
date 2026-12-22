import { graphql, readInlineData } from 'react-relay';
import type { incidentSettings_settings$key } from '@/__generated__/incidentSettings_settings.graphql';
import { OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import { rawIdOfType } from '@/lib/relay-id';

/**
 * What happens when an update goes wrong, as a policy and the tenant's defaults for new policies both store it.
 * `@inline`, because plain functions read it: the policy form, Settings' Incident Defaults, the New Policy form.
 */
const incidentSettingsFragment = graphql`
  fragment incidentSettings_settings on OsUpdateIncidentSettings @inline {
    createIncident
    severity
    createTicket
    ticketStatusId
    ticketAssigneeId
  }
`;

export interface IncidentSettings {
  createIncident: boolean;
  /** Null while no incident is made: the API reads it only then. */
  severity: OsUpdateIncidentSeverity | null;
  createTicket: boolean;
  /** Null = the workspace's default status, and nobody. */
  ticketStatusId: string | null;
  ticketAssigneeId: string | null;
}

/** The severity an incident starts at when none is stored: the design's default. */
export const DEFAULT_INCIDENT_SEVERITY = OsUpdateIncidentSeverity.MEDIUM;

/** A severity this build knows, else null (a newer server may send one the schema here does not list). */
export function knownSeverity(value: string | null | undefined): OsUpdateIncidentSeverity | null {
  return Object.values(OsUpdateIncidentSeverity).find(severity => severity === value) ?? null;
}

export function readIncidentSettings(ref: incidentSettings_settings$key): IncidentSettings {
  const settings = readInlineData(incidentSettingsFragment, ref);
  return {
    createIncident: settings.createIncident,
    severity: knownSeverity(settings.severity),
    createTicket: settings.createTicket,
    ticketStatusId: settings.ticketStatusId ?? null,
    ticketAssigneeId: settings.ticketAssigneeId ?? null,
  };
}

/**
 * `OsUpdateIncidentSettingsInput` as the API accepts it: a severity only with an incident (and then one is required),
 * a ticket only with an incident. The ticket's status and assignee go only with a ticket (the API checks both even when
 * it opens none, so a status deleted since would refuse every later save), as raw ids, which is what this API stores.
 */
export function incidentSettingsInput(settings: IncidentSettings) {
  const createTicket = settings.createIncident && settings.createTicket;
  const { ticketStatusId, ticketAssigneeId } = settings;
  return {
    createIncident: settings.createIncident,
    severity: settings.createIncident ? (settings.severity ?? DEFAULT_INCIDENT_SEVERITY) : null,
    createTicket,
    ticketStatusId: createTicket && ticketStatusId ? rawIdOfType('TicketStatusDefinition', ticketStatusId) : null,
    ticketAssigneeId: createTicket && ticketAssigneeId ? rawIdOfType('User', ticketAssigneeId) : null,
  };
}

/** The two switches, worded once for the policy form and Settings' Incident Defaults. */
export const INCIDENT_COPY = {
  createIncident: {
    label: 'Create an incident',
    description:
      'A device opens a Policy failed incident when an update fails twice. The incident closes by itself once the cause is gone. Off: you get an Update failed notification instead.',
  },
  createTicket: {
    label: 'Create a ticket',
    description: "Each new incident also creates a ticket for the device's customer, linked to the incident.",
  },
  severity: 'Severity',
} as const;
