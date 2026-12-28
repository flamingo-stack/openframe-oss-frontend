'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateAgeCell_osUpdate$key } from '@/__generated__/osUpdateAgeCell_osUpdate.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { formatAgeInDays } from '@/lib/format-date';

const osUpdateAgeCellFragment = graphql`
  fragment osUpdateAgeCell_osUpdate on OsUpdate {
    publishedAt
    firstSeenAt
  }
`;

/** AGE column: days since Microsoft released the update, else since a device first reported it. */
export function OsUpdateAgeCell({ osUpdate, now }: { osUpdate: osUpdateAgeCell_osUpdate$key; now: number }) {
  const data = useFragment(osUpdateAgeCellFragment, useLoadingScope() ? null : osUpdate);
  return (
    <ValueText value={data ? formatAgeInDays(data.publishedAt ?? data.firstSeenAt, now) : null} skeletonWidth="w-10" />
  );
}
