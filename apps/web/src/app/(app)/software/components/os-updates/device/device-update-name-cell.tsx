'use client';

import { TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdateNameCell_update$key } from '@/__generated__/deviceUpdateNameCell_update.graphql';
import { deviceUpdateName } from './device-update-name';

const deviceUpdateNameCellFragment = graphql`
  fragment deviceUpdateNameCell_update on DeviceOsUpdate {
    ...deviceUpdateName_update
  }
`;

/** UPDATE column of the device's updates. */
export function DeviceUpdateNameCell({ update }: { update: deviceUpdateNameCell_update$key }) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const data = useFragment(deviceUpdateNameCellFragment, useLoadingScope() ? null : update);
  return <TruncateText>{data ? deviceUpdateName(data) : ''}</TruncateText>;
}
