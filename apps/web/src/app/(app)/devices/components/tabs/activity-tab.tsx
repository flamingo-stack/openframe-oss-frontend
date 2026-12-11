'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { AuditLogList } from '@/app/(app)/logs-page/audit/components/audit-log-list';
import { deviceAuditNote, deviceAuditPlace } from '@/app/(app)/logs-page/audit/lib/audit-place';
import type { Device } from '../../types/device.types';

/**
 * The device's Activity: its audit log, everything done to the device or from it (`deviceAuditPlace`), with the line
 * that says so above the search. `useDeviceTabs` shows the tab only where the audit log is on. While the device is
 * read, the list draws its loading form and reads nothing.
 */
export function ActivityTab({ device }: { device: Device | null }) {
  const machineId = device?.machineId ?? '';
  return (
    <LoadingWhen loading={!machineId}>
      <AuditLogList
        place={deviceAuditPlace(machineId)}
        header={
          device && (
            <p className="text-ods-text-secondary text-h6">
              {deviceAuditNote(getDeviceName(device) || device.machineId)}
            </p>
          )
        }
      />
    </LoadingWhen>
  );
}
