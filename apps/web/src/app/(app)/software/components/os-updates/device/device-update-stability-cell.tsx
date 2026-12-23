'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdateStabilityCell_update$key } from '@/__generated__/deviceUpdateStabilityCell_update.graphql';
import { deviceStabilityValue } from '../shared/os-update-stability';
import { WarningValue } from '../shared/warning-value';

const deviceUpdateStabilityCellFragment = graphql`
  fragment deviceUpdateStabilityCell_update on DeviceOsUpdate {
    stability {
      status
      score
      reasons {
        type
      }
    }
  }
`;

/** STABILITY column of the device's updates (design D1): its score of its latest install, ⚠ under 7 with the why. */
export function DeviceUpdateStabilityCell({ update: ref }: { update: deviceUpdateStabilityCell_update$key }) {
  const update = useFragment(deviceUpdateStabilityCellFragment, useLoadingScope() ? null : ref);
  return <WarningValue value={update ? deviceStabilityValue(update.stability) : null} />;
}
