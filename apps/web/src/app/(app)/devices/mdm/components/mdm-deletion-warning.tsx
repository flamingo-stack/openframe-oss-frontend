'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import type { Device } from '../../types/device.types';
import { useDeviceMdmSource } from '../hooks/use-device-mdm-menu';
import { useRowMdmSource } from '../hooks/use-row-mdm';
import { type DeviceDeletion, MDM_UNREAD_DELETION_WARNING, mdmDeletionWarning } from '../utils/mdm-presentation';

/**
 * What deleting a Windows PC takes with it, under the text of the Delete Device and Force Delete confirmations; nothing
 * for a device MDM has no part in. Mounted with the open dialog, and asks the server each time: the state moves on its
 * own as the PC checks in, and a key stored since the page was read is lost all the same. A device table's row shows
 * what the table read until the answer lands. Keyed by the device: it holds on to the last state it read.
 */
export function MdmDeletionWarning({ device, deletion }: { device: Device; deletion: DeviceDeletion }) {
  const rowSource = useRowMdmSource(device);
  const { source: ownSource, isLoading, unread } = useDeviceMdmSource(device, 'network-only');
  const source = ownSource ?? rowSource;
  const current = source ? mdmDeletionWarning(source, deletion) : undefined;
  // Both reads share one record in the store, so a null answer to either empties both: what was known stays. Held as
  // text, since a state read twice is never the same object. Undefined: nothing read yet.
  const [known, setKnown] = useState(current);
  if (current !== undefined && current !== known) setKnown(current);
  const loading = useLoadingScope() || (isLoading && known === undefined);

  const unreadWarning = unread ? MDM_UNREAD_DELETION_WARNING : null;
  const warning = known === undefined ? unreadWarning : known;
  return (
    // Mounted even while empty: a live region that arrives together with its text is not announced.
    <div role="status" aria-busy={loading || undefined} className="empty:sr-only">
      {loading && <TextLineSkeleton type="h4" lines={2} className="w-full" />}
      {!loading && warning && <p className="text-ods-text-primary text-h4">{warning}</p>}
    </div>
  );
}
