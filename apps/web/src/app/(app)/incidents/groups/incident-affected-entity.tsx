import { CloudIcon, MonitorIcon, UserIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ReactNode } from 'react';
import { InsightAffectedType } from '@/generated/schema-enums';
import { INCIDENT_AFFECTED_TYPE_LABELS, labelOf } from '../utils/incident-labels';

/**
 * What an incident or one of its findings is about (`InsightAffectedEntity`): a device, a user or a cloud tenant. The
 * type keeps the artifact's own union, so a type this build does not know still shows its name.
 */
export interface AffectedEntity {
  type: string;
  /** The raw id: for a DEVICE `Machine.machineId`, which the device route takes. */
  entityId: string;
  /** Null when the API does not know the name. */
  name: string | null;
}

/** The entity's type as an icon named for screen readers; nothing for a type this build has no icon for. */
export function AffectedTypeIcon({ type }: { type: string }): ReactNode {
  const label = labelOf(INCIDENT_AFFECTED_TYPE_LABELS, type);
  switch (type) {
    case InsightAffectedType.DEVICE:
      return <MonitorIcon className="size-5" role="img" aria-label={label} />;
    case InsightAffectedType.USER:
      return <UserIcon className="size-5" role="img" aria-label={label} />;
    case InsightAffectedType.CLOUD_TENANT:
      return <CloudIcon className="size-5" role="img" aria-label={label} />;
    default:
      return null;
  }
}
