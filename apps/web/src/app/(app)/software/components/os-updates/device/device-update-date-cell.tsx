'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdateDateCell_update$key } from '@/__generated__/deviceUpdateDateCell_update.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';

const deviceUpdateDateCellFragment = graphql`
  fragment deviceUpdateDateCell_update on DeviceOsUpdate {
    status
    installedAt
    lastInstallFailedAt
  }
`;

/** DATE column of the device's updates: when a failed update last failed, else when the update was installed. */
export function DeviceUpdateDateCell({ update: ref }: { update: deviceUpdateDateCell_update$key }) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const update = useFragment(deviceUpdateDateCellFragment, useLoadingScope() ? null : ref);
  const at = update?.status === OsUpdateOnDeviceStatus.FAILED ? update.lastInstallFailedAt : update?.installedAt;
  const date = at ? parseInstant(at) : null;
  return <ValueText value={date ? formatDate(date) : null} skeletonWidth="w-20" />;
}
