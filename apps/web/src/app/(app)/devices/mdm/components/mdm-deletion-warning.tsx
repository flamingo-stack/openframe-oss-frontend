'use client';

import { TextLineSkeleton, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components';
import type { Device } from '../../types/device.types';
import { useDeviceMdmSource } from '../hooks/use-device-mdm-menu';
import { useRowMdmSource } from '../hooks/use-row-mdm';
import { type DeviceDeletion, mdmDeletionWarning } from '../utils/mdm-presentation';

/**
 * What deleting a Windows PC takes with it, under the text of the Delete Device and Force Delete confirmations; nothing
 * for a device MDM has no part in. Mounted with the open dialog, so it asks only then, and only where nobody has: a
 * device table's rows and the device page have the state already, the Trash reads none for its rows.
 */
export function MdmDeletionWarning({ device, deletion }: { device: Device; deletion: DeviceDeletion }) {
  const rowSource = useRowMdmSource(device);
  const { source: ownSource, isLoading } = useDeviceMdmSource(device, rowSource === null);
  const loading = useLoadingScope() || isLoading;
  if (loading) return <TextLineSkeleton type="h4" lines={2} className="w-full" />;

  const source = rowSource ?? ownSource;
  const warning = source && mdmDeletionWarning(source, deletion);
  return warning ? <p className="text-ods-text-primary text-h4">{warning}</p> : null;
}
