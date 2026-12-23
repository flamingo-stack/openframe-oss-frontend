'use client';

import { LogDrawer, type LogDrawerInfoField } from '@flamingo-stack/openframe-frontend-core/components/features';
import { CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { NO_ITEMS } from '@/app/components/shared';
import { logDrawerDeviceCard } from '@/app/components/shared/log-drawer-device-card';
import { formatDateTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { deviceLogLevelVariant } from '../../../utils/device-log-level';
import type { DeviceLogEntry } from './device-log-entry';

interface DeviceLogDrawerProps {
  /** The line open in the drawer; null closes it. */
  entry: DeviceLogEntry | null;
  onClose: () => void;
  /**
   * The device the list belongs to — the drawer's device card, as on the Logs page.
   * A line that names its own device wins over it; a tenant-wide list passes nothing
   * and the card follows the line, or stays away when the line has no device.
   */
  deviceId?: string;
}

function infoFields(entry: DeviceLogEntry): LogDrawerInfoField[] {
  const fields: LogDrawerInfoField[] = [{ label: 'Received', value: entry.timestamp }];
  if (entry.agentTimestamp != null) fields.push({ label: 'Agent Timestamp', value: entry.agentTimestamp });
  if (entry.hostname) fields.push({ label: 'Hostname', value: entry.hostname });
  if (entry.count != null && entry.count > 1) fields.push({ label: 'Occurrences', value: formatCount(entry.count) });
  return fields;
}

/** Device Logs → a line's details, in the Logs page's own "Log Details" drawer. */
export function DeviceLogDrawer({ entry, onClose, deviceId }: DeviceLogDrawerProps) {
  const { copy, copied } = useCopyToClipboard({ successDescription: 'Log line copied' });
  const isOpen = entry !== null;
  const openerRef = useRef<HTMLElement | null>(null);

  // The drawer is a non-modal Radix dialog with no Trigger, so on close Radix has nothing to hand focus back to and it
  // falls to <body>. Remember what opened it (a row's "Open log details" button) and return focus there. A layout
  // effect: it runs before the drawer's own effect moves focus to its Close button.
  useLayoutEffect(() => {
    if (isOpen && openerRef.current === null && document.activeElement instanceof HTMLElement) {
      openerRef.current = document.activeElement;
    }
  }, [isOpen]);
  useEffect(() => {
    if (isOpen) return;
    const opener = openerRef.current;
    openerRef.current = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }, [isOpen]);

  return (
    <LogDrawer
      isOpen={entry !== null}
      onClose={onClose}
      // pre-wrap keeps the message's own line breaks.
      description={entry && <div className="whitespace-pre-wrap break-words">{entry.message}</div>}
      statusTag={entry ? { label: entry.level, variant: deviceLogLevelVariant(entry.level) } : undefined}
      timestamp={entry ? formatDateTime(entry.timestamp) : undefined}
      infoFields={entry ? infoFields(entry) : NO_ITEMS}
      deviceCard={logDrawerDeviceCard(entry?.machineId ?? deviceId, onClose)}
    >
      {entry && (
        <div>
          <Button
            variant="outline"
            size="small"
            leftIcon={
              copied ? <CheckIcon className="text-ods-success" /> : <Copy02Icon className="text-ods-text-secondary" />
            }
            onClick={() => {
              void copy(entry.message);
            }}
          >
            Copy
          </Button>
        </div>
      )}
    </LogDrawer>
  );
}
