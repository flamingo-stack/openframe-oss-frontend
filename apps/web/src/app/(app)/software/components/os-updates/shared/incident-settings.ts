import { graphql, readInlineData } from 'react-relay';
import type { incidentSettings_settings$key } from '@/__generated__/incidentSettings_settings.graphql';
import { OsUpdateIncidentSeverity } from '@/generated/schema-enums';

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
  /** No control sets these two yet: they are restated as stored, so a save keeps what the API set. */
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
 * a ticket only with an incident.
 */
export function incidentSettingsInput(settings: IncidentSettings) {
  return {
    createIncident: settings.createIncident,
    severity: settings.createIncident ? (settings.severity ?? DEFAULT_INCIDENT_SEVERITY) : null,
    createTicket: settings.createIncident && settings.createTicket,
    ticketStatusId: settings.ticketStatusId,
    ticketAssigneeId: settings.ticketAssigneeId,
  };
}

/** The two switches, worded once for the policy form and Settings' Incident Defaults. */
export const INCIDENT_COPY = {
  createIncident: {
    label: 'Create an incident',
    description:
      "A device opens a Policy failed incident when an update fails twice, or when an exploited update isn't in effect 24 hours after it was due. The incident closes by itself once the cause is gone. Off: you get an Update failed or Exploited update overdue notification instead.",
  },
  createTicket: {
    label: 'Create a ticket',
    description: "Each new incident also creates a ticket for the device's customer, linked to the incident.",
  },
  severity: 'Severity',
} as const;
