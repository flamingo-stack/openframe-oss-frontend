'use client';

import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osPolicyWhenCell_policy$key } from '@/__generated__/osPolicyWhenCell_policy.graphql';
import { whenLabel } from '../shared/os-update-presentation';

const osPolicyWhenCellFragment = graphql`
  fragment osPolicyWhenCell_policy on OsUpdatePolicy {
    daysAfterRelease
    installWindow {
      daysOfWeek
      fromTime
      toTime
    }
  }
`;

/** WHEN column: the install window and the wait after release ("Sun 01:00–05:00", "Any time"). */
export function OsPolicyWhenCell({ policy }: { policy: osPolicyWhenCell_policy$key }) {
  const data = useFragment(osPolicyWhenCellFragment, useLoadingScope() ? null : policy);
  return <TruncateText>{data ? whenLabel(data.installWindow, data.daysAfterRelease) : ''}</TruncateText>;
}
