'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateStabilityCell_osUpdate$key } from '@/__generated__/osUpdateStabilityCell_osUpdate.graphql';
import { tenantStabilityValue } from '../shared/os-update-stability';
import { WarningValue } from '../shared/warning-value';

const osUpdateStabilityCellFragment = graphql`
  fragment osUpdateStabilityCell_osUpdate on OsUpdate {
    stability {
      medianScore
      ratedDeviceCount
      collectingDeviceCount
      worseDeviceCount
      blueScreenDeviceCount
      problem
    }
  }
`;

/** STABILITY column (design U1): the median score of the devices that installed it, ⚠ when they got worse. */
export function OsUpdateStabilityCell({ osUpdate }: { osUpdate: osUpdateStabilityCell_osUpdate$key }) {
  const data = useFragment(osUpdateStabilityCellFragment, useLoadingScope() ? null : osUpdate);
  return <WarningValue value={data ? tenantStabilityValue(data.stability) : null} />;
}
