'use client';

import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import { IncidentStatusTag } from '@/app/(app)/incidents/components/incident-tags';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { routes } from '@/lib/routes';
import type { ProfileIncident } from './use-profiles';

/** The row's incident: its status tag (and, on a device, its age), linking to it; "Open" while its status is read. */
export function ProfileIncidentCell({
  incidentId,
  incidents,
  showAge,
}: {
  incidentId: string | null;
  incidents: ReadonlyMap<string, ProfileIncident> | undefined;
  showAge?: boolean;
}) {
  if (!incidentId) return EMPTY_VALUE;
  const incident = incidents?.get(incidentId);
  return (
    <Link
      href={routes.incidents.details(incidentId)}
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
