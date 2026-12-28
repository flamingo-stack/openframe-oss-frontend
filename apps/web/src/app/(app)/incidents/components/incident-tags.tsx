import { Tag, type TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { InsightSeverity, InsightStatus } from '@/generated/schema-enums';

type TagVariant = NonNullable<TagProps['variant']>;

// Figma: CRITICAL is the filled error tag, HIGH the muted error one, MEDIUM the
// muted warning, LOW/INFO the grey stamp.
const SEVERITY_VARIANT: Record<InsightSeverity, TagVariant> = {
  CRITICAL: 'critical',
  HIGH: 'error',
  MEDIUM: 'warning',
  LOW: 'grey',
  INFO: 'grey',
};

// Figma: NEW is the accent stamp, ACKNOWLEDGED outlined, SNOOZED/ARCHIVED grey,
// RESOLVED the muted success tag.
const STATUS_VARIANT: Record<InsightStatus, TagVariant> = {
  NEW: 'primary',
  ACKNOWLEDGED: 'outline',
  SNOOZED: 'grey',
  RESOLVED: 'success',
  ARCHIVED: 'grey',
};

// `value` is a Relay enum, which may be `"%future added value"` — an unknown
// member gets the neutral stamp with its raw name rather than nothing.
const variantOf = (map: Record<string, TagVariant>, value: string): TagVariant => map[value] ?? 'grey';

/** The severity tag's look, for a tag drawn outside these components ("Needs your attention"). */
export const incidentSeverityVariant = (severity: string): TagVariant => variantOf(SEVERITY_VARIANT, severity);

// Each tag switches itself: without its value (the incident is not read yet), or in a loading scope, it is the
// tag's own skeleton.

export function IncidentSeverityTag({ severity }: { severity?: string }) {
  if (!severity) return <Tag label="" loading />;
  return <Tag label={severity} variant={incidentSeverityVariant(severity)} />;
}

export function IncidentStatusTag({ status }: { status?: string }) {
  if (!status) return <Tag label="" loading />;
  return <Tag label={status} variant={variantOf(STATUS_VARIANT, status)} />;
}
