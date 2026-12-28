'use client';

import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceCustomerCell_device$key } from '@/__generated__/osUpdateDeviceCustomerCell_device.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';

const osUpdateDeviceCustomerCellFragment = graphql`
  fragment osUpdateDeviceCustomerCell_device on OsUpdateOnDevice {
    machine {
      organization {
        name
      }
    }
  }
`;

/** CUSTOMER column: the customer the device belongs to. */
export function OsUpdateDeviceCustomerCell({ device }: { device: osUpdateDeviceCustomerCell_device$key }) {
  const data = useFragment(osUpdateDeviceCustomerCellFragment, useLoadingScope() ? null : device);
  if (!data) return <TruncateText>{''}</TruncateText>;
  return <TruncateText>{data.machine?.organization?.name ?? EMPTY_VALUE}</TruncateText>;
}
