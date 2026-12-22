'use client';

import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ValueText } from '@/app/components/shared/value-text';
import type { IncidentRow } from '../utils/incident-transform';

interface IncidentAssigneeNameProps {
  assignee?: IncidentRow['assignee'];
  loading?: boolean;
}

/** Who holds the incident, or "Unassigned"; a deleted holder is red. A bar while the incident is read. */
export function IncidentAssigneeName({ assignee, loading: loadingProp }: IncidentAssigneeNameProps) {
  const loading = useLoadingScope() || !!loadingProp;
  // `TruncateText`'s own bar is a share of its parent's width, and a table cell's wrapper is only as wide as its content.
  if (loading) return <ValueText value={null} loading />;
  return (
    <TruncateText
      tone={assignee ? 'primary' : 'secondary'}
      className={assignee?.deleted ? 'text-ods-error' : undefined}
    >
      {assignee?.name ?? 'Unassigned'}
    </TruncateText>
  );
}
