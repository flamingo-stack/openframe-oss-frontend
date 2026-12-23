'use client';

import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateSeverityCell_osUpdate$key } from '@/__generated__/osUpdateSeverityCell_osUpdate.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { severityTag } from '../shared/os-update-presentation';

const osUpdateSeverityCellFragment = graphql`
  fragment osUpdateSeverityCell_osUpdate on OsUpdate {
    severity
  }
`;

/** SEVERITY column: Microsoft's rating as a tag, the empty mark for an update it did not rate. */
export function OsUpdateSeverityCell({ osUpdate }: { osUpdate: osUpdateSeverityCell_osUpdate$key }) {
  const data = useFragment(osUpdateSeverityCellFragment, useLoadingScope() ? null : osUpdate);
  if (!data) return <Tag label="" size="compact" />;
  const tag = severityTag(data.severity);
  if (!tag) return <span className="text-ods-text-secondary">{EMPTY_VALUE}</span>;
  return <Tag label={tag.label} variant={tag.variant} size="compact" />;
}
