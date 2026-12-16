import { graphql, readInlineData } from 'react-relay';
import type { incidentSettingsFields_settings$key } from '@/__generated__/incidentSettingsFields_settings.graphql';
import { IncidentSettingsSource, InsightSeverity } from '@/generated/schema-enums';

/**
 * One scope's Incident Settings: the tenant defaults, or what one customer runs with. Read by the tenant page, the
 * customer tab and every mutation's answer, so an answer rewrites the scope the page shows.
 */
export const incidentSettingsFieldsFragment = graphql`
  fragment incidentSettingsFields_settings on IncidentSettings @inline {
    organizationId
    responseTimes {
      source
      acknowledgementLasts {
        severity
        minutes
      }
    }
    tickets {
      source
      autoTicketMinSeverity
    }
  }
`;

export interface AcknowledgementLasts {
  severity: InsightSeverity;
  /** Null: an acknowledgement of this severity never runs out. */
  minutes: number | null;
}

export interface IncidentSettingsValues {
  /** Raw `Organization.organizationId`; null for the tenant defaults. */
  organizationId: string | null;
  responseTimes: {
    /** The customer stores the section itself; false when it takes the tenant defaults (always false on the tenant). */
    own: boolean;
    /** One entry per severity, most severe first. */
    lasts: AcknowledgementLasts[];
  };
  tickets: {
    own: boolean;
    /** The least severe incident that opens a ticket by itself; null when none does. */
    minSeverity: InsightSeverity | null;
  };
}

const SEVERITIES = new Set<string>(Object.values(InsightSeverity));

function isSeverity(value: string | null | undefined): value is InsightSeverity {
  return value != null && SEVERITIES.has(value);
}

export function toIncidentSettings(ref: incidentSettingsFields_settings$key): IncidentSettingsValues {
  const node = readInlineData(incidentSettingsFieldsFragment, ref);
  return {
    organizationId: node.organizationId ?? null,
    responseTimes: {
      own: node.responseTimes.source === IncidentSettingsSource.OWN,
      // A severity this build does not know is left out: it has no label to show.
      lasts: node.responseTimes.acknowledgementLasts.flatMap(entry =>
        isSeverity(entry.severity) ? [{ severity: entry.severity, minutes: entry.minutes ?? null }] : [],
      ),
    },
    tickets: {
      own: node.tickets.source === IncidentSettingsSource.OWN,
      minSeverity: isSeverity(node.tickets.autoTicketMinSeverity) ? node.tickets.autoTicketMinSeverity : null,
    },
  };
}
