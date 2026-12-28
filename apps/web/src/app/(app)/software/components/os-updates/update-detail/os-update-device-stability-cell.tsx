'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceStabilityCell_device$key } from '@/__generated__/osUpdateDeviceStabilityCell_device.graphql';
import { deviceStabilityValue } from '../shared/os-update-stability';
import { WarningValue } from '../shared/warning-value';

const osUpdateDeviceStabilityCellFragment = graphql`
  fragment osUpdateDeviceStabilityCell_device on OsUpdateOnDevice {
    stability {
      status
      score
      reasons {
        type
      }
    }
  }
`;

/** STABILITY of the update on one device (design U2): the score of its latest install, ⚠ under 7 with the why. */
export function OsUpdateDeviceStabilityCell({ device: ref }: { device: osUpdateDeviceStabilityCell_device$key }) {
  const device = useFragment(osUpdateDeviceStabilityCellFragment, useLoadingScope() ? null : ref);
  return <WarningValue value={device ? deviceStabilityValue(device.stability) : null} />;
}
