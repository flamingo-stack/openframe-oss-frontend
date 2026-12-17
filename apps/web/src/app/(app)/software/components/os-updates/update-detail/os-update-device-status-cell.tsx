'use client';

import { Tag, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateDeviceStatusCell_device$key } from '@/__generated__/osUpdateDeviceStatusCell_device.graphql';
import { deviceStatusNote, deviceStatusTag } from '../shared/os-update-presentation';

const osUpdateDeviceStatusCellFragment = graphql`
  fragment osUpdateDeviceStatusCell_device on OsUpdateOnDevice {
    status
    lastInstallErrorCode
    machine {
      connectivity
    }
  }
`;

/** STATUS column: the status tag, and beside it why: the failure's code, or that the device is offline. */
export function OsUpdateDeviceStatusCell({ device }: { device: osUpdateDeviceStatusCell_device$key }) {
  const data = useFragment(osUpdateDeviceStatusCellFragment, useLoadingScope() ? null : device);
  if (!data) return <Tag label="" variant="grey" size="compact" />;
  const tag = deviceStatusTag(data.status);
  const note = deviceStatusNote(data.status, data.lastInstallErrorCode, data.machine?.connectivity);
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <Tag label={tag.label} variant={tag.variant} size="compact" />
      {note && <TruncateText className="text-ods-text-secondary text-h6">{note}</TruncateText>}
    </div>
  );
}
