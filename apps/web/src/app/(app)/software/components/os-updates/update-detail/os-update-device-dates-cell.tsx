'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceDatesCell_device$key } from '@/__generated__/osUpdateDeviceDatesCell_device.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { formatDate } from '@/lib/format-date';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';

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
  // A row still being read (a loading scope) has no fragment to read: the value draws its loading form.
  const data = useFragment(osUpdateDeviceDatesCellFragment, useLoadingScope() ? null : device);
  return <ValueText value={data ? dateLabel(data[date], date) : null} skeletonWidth="w-24" />;
}

function dateLabel(instant: Instant | null | undefined, date: OsUpdateDeviceDate): string | null {
  if (!instant) return null;
  if (date === 'lastScanAt') return formatRelativeTime(instant);
  const day = parseInstant(instant);
  return day ? formatDate(day) : null;
}
