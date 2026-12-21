'use client';

import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useFragment } from 'react-relay';
import type { osUpdateNotices_osUpdate$key } from '@/__generated__/osUpdateNotices_osUpdate.graphql';
import { pluralize } from '@/lib/pluralize';
import { OsNotice } from '../shared/os-notice';

const osUpdateNoticesFragment = graphql`
  fragment osUpdateNotices_osUpdate on OsUpdate {
    skippedAt
    exploited
    pendingDeviceCount
  }
`;

interface OsUpdateNoticesProps {
  update: osUpdateNotices_osUpdate$key;
  onAllow: () => void;
  allowing: boolean;
  onUpdateAll: () => void;
}

/** The notice under the title (design U2c): the update is skipped, or a vulnerability it fixes is being exploited. */
export function OsUpdateNotices({ update: ref, onAllow, allowing, onUpdateAll }: OsUpdateNoticesProps) {
  const update = useFragment(osUpdateNoticesFragment, ref);
  const notInstalled = update.pendingDeviceCount;
  if (update.skippedAt) {
    return (
      <OsNotice
        tone="info"
        title={`Skipped ${formatRelativeTime(update.skippedAt).toLowerCase()}`}
        description={`OpenFrame won't install it on the ${pluralize(notInstalled, 'device')} that ${notInstalled === 1 ? "doesn't" : "don't"} have it, and won't remove it where it's installed. A device without a policy may still get it from Windows itself.`}
        actions={[{ label: 'Allow This Update', onClick: onAllow, disabled: allowing }]}
      />
    );
  }
  if (!update.exploited || notInstalled === 0) return null;
  return (
    <OsNotice
      tone="warning"
      title="A vulnerability this update fixes is being exploited"
      description={`It is missing on ${pluralize(notInstalled, 'device')}. Devices in an auto-update policy install it when their policy says, like any other update; run "Update All" to install it now.`}
      actions={[{ label: 'Update All', primary: true, onClick: onUpdateAll }]}
    />
  );
}
