'use client';

import { Tag, TruncateText, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceUpdateStatusCell_update$key } from '@/__generated__/deviceUpdateStatusCell_update.graphql';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { deviceStatusNote, deviceStatusTag, isSkippedOn } from '../shared/os-update-presentation';

const deviceUpdateStatusCellFragment = graphql`
  fragment deviceUpdateStatusCell_update on DeviceOsUpdate {
    status
    lastInstallErrorCode
    osUpdate {
      skippedAt
    }
  }
`;

/** The note beside a status: the update page's (why it failed), or that it waits because no policy installs it. */
function statusNote(status: string, errorCode: string | null | undefined, hasPolicy: boolean): string | null {
  const note = deviceStatusNote(status, errorCode, null);
  if (note) return note;
  return status === OsUpdateOnDeviceStatus.NOT_INSTALLED && !hasPolicy ? 'No policy' : null;
}

interface DeviceUpdateStatusCellProps {
  update: deviceUpdateStatusCell_update$key;
  /** The device is in a policy: an update not installed yet is on its way, not waiting for a technician. */
  hasPolicy: boolean;
}

/** STATUS column of the device's updates (designs D1, D1b): installed plain, anything else a tag. */
export function DeviceUpdateStatusCell({ update: ref, hasPolicy }: DeviceUpdateStatusCellProps) {
  // A row still being read (a loading scope) has no fragment to read: the cell draws its loading form.
  const update = useFragment(deviceUpdateStatusCellFragment, useLoadingScope() ? null : ref);
  if (!update) return <Tag label="" size="compact" />;
  const skipped = Boolean(update.osUpdate?.skippedAt);
  const tag = deviceStatusTag(update.status, skipped);
  // Installed is the row's plain word, not a tag (design D1); the word is the status map's.
  if (update.status === OsUpdateOnDeviceStatus.INSTALLED) return <span>{tag.label}</span>;
  const note = isSkippedOn(update.status, skipped)
    ? null
    : statusNote(update.status, update.lastInstallErrorCode, hasPolicy);
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <Tag label={tag.label} variant={tag.variant} size="compact" />
      {note && <TruncateText className="text-ods-text-secondary">{note}</TruncateText>}
    </div>
  );
}
