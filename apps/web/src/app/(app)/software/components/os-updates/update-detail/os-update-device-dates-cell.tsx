'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceDatesCell_device$key } from '@/__generated__/osUpdateDeviceDatesCell_device.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';

const osUpdateDeviceDatesCellFragment = graphql`
  fragment osUpdateDeviceDatesCell_device on OsUpdateOnDevice {
    pendingSince
    installedAt
    lastScanAt
  }
`;

/** Which date of the device the column shows: the two days as a date, the last scan as an age. */
export type OsUpdateDeviceDate = 'pendingSince' | 'installedAt' | 'lastScanAt';

/** PENDING SINCE, INSTALLED ON and LAST SCAN: one of the device's dates for the update. */
export function OsUpdateDeviceDatesCell({
  device,
  date,
}: {
  device: osUpdateDeviceDatesCell_device$key;
  date: OsUpdateDeviceDate;
}) {
  const data = useFragment(osUpdateDeviceDatesCellFragment, useLoadingScope() ? null : device);
  const instant = data?.[date];
  if (!data) return null;
  if (!instant) return EMPTY_VALUE;
  if (date === 'lastScanAt') return formatRelativeTime(instant);
  const day = parseInstant(instant);
  return day ? formatDate(day) : EMPTY_VALUE;
}
