'use client';

import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import { IncidentStatusTag } from '@/app/(app)/incidents/components/incident-tags';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import type { ProfileIncident } from './use-profile-incidents';

/** The row's incident: its status tag (and, on a device, its age), linking to it; "Open" while its status is read. */
export function ProfileIncidentCell({
  incidentId,
  incidents,
  showAge,
}: {
  incidentId: string | null;
  incidents: ReadonlyMap<string, ProfileIncident>;
  showAge?: boolean;
}) {
  if (!incidentId) return EMPTY_VALUE;
  const incident = incidents.get(incidentId);
  return (
    <Link
      // The incident page reads the global id; a result row may carry the stored one.
      href={routes.incidents.details(ensureGlobalIdForType('Insight', incidentId))}
      data-no-row-click
      className="flex min-w-0 items-center gap-[var(--spacing-system-xs)] text-ods-accent hover:underline"
    >
      {incident ? <IncidentStatusTag status={incident.status} /> : 'Open'}
      {incident && showAge && (
        <span className="truncate text-ods-text-secondary text-h6">{formatRelativeTime(incident.detectedAt)}</span>
      )}
    </Link>
  );
}
