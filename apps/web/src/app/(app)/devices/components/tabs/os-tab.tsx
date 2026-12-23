'use client';

import { InfoCard } from '@flamingo-stack/openframe-frontend-core';
import { TerminalMonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { EMPTY_CARD, labelsOf } from '@/app/components/shared/info-card-loading';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTimeOnDevice } from '@/lib/format-date';
import type { Device } from '../../types/device.types';
import { type DeviceInfoRow, deviceInfoItems, hasDeviceInfo } from '../../utils/device-info-rows';
import { OsTabUpdates } from './os-tab-updates';
import { TabAdminOnlyEmptyState } from './tab-admin-only-empty-state';
import { TabDeployingEmptyState, TabEmptyState } from './tab-empty-state';
import { TabUnsupportedEmptyState } from './tab-unsupported-empty-state';

interface OsTabProps {
  device: Device | null;
}

function formatUptime(seconds?: number): string | undefined {
  if (!seconds || seconds <= 0) return undefined;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes && !days) parts.push(`${minutes}m`);
  return parts.join(' ') || '< 1m';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <h3 className="uppercase text-ods-text-secondary text-h5">{title}</h3>
      {children}
    </section>
  );
}

function OsEmptyState() {
  return (
    <TabEmptyState
      icon={<TerminalMonitorIcon />}
      title="No OS data found"
      description="Operating system details for this device will appear here."
    />
  );
}

/** The names the OS card titles a client-reported `osType` with (the GraphQL `OsType` enum). */
const OS_TYPE_NAMES: Record<string, string> = { MAC_OS: 'macOS', WINDOWS: 'Windows' };

const BOOT_TITLE = 'Boot & Time';
const MANAGEMENT_TITLE = 'Fleet';

export function OsTab({ device }: OsTabProps) {
  const loading = useLoadingScope();
  // `Date.now()` in render makes the component impure: two renders of the same
  // device disagree, and the compiler cannot memoize around it. Sampled once on
  // mount instead — the figure is a coarse "3 days", and it already only moved
  // when something else happened to re-render this tab. Declared before the
  // early return below, because hooks may not be called conditionally.
  const [nowSeconds] = useState(() => Math.floor(Date.now() / 1000));
  const [noticeSlot, setNoticeSlot] = useState<HTMLElement | null>(null);

  if (!loading && !device) {
    return <OsEmptyState />;
  }

  // An OS below Fleet's minimum with no live Fleet: Fleet's OS details will never come, so the tab shows only what
  // the OpenFrame client reports, its OS version (Figma 5049-125023), or the unsupported placeholder before it has.
  if (!loading && device?.sources?.fleet === 'skipped-unsupported') {
    if (!device.osVersion) return <TabUnsupportedEmptyState icon={<TerminalMonitorIcon />} />;
    return (
      <div className="grid grid-cols-1 gap-[var(--spacing-system-l)] content-lg:grid-cols-3">
        <Section title="Operating System">
          <InfoCard
            className="flex-1"
            data={{
              title:
                (device.osType && OS_TYPE_NAMES[device.osType.toUpperCase()]) || device.osType || 'Operating System',
              subtitle: 'Reported by the OpenFrame client',
              items: deviceInfoItems([{ label: 'Version', value: device.osVersion }]),
            }}
          />
        </Section>
      </div>
    );
  }

  // OPERATING SYSTEM — name/version/build/platform identity from Fleet + GraphQL.
  const osTitle = device?.os_version || device?.operating_system || device?.osType;
  const osSubtitle = device?.code_name || device?.platform_like;
  const osRows: DeviceInfoRow[] = [
    { label: 'Platform', value: device?.platform || device?.osType },
    { label: 'Version', value: device?.osVersion },
    { label: 'Build', value: device?.build || device?.osBuild },
    { label: 'Architecture', value: device?.cpu_type },
    { label: 'OS UUID', value: device?.osUuid, copyable: true },
  ];
  const hasOs = Boolean(osTitle || osSubtitle || hasDeviceInfo(osRows));

  // BOOT & TIME — boot/uptime + locale + current session. Boot and enrolment
  // happened on the device, so they read on the device's clock (its zone is the
  // row below), on the viewer's only when the device has not reported a zone.
  const uptimeSeconds = device?.boot_time ? Math.max(0, nowSeconds - device?.boot_time) : undefined;
  const lastBoot = device?.last_restarted_at
    ? formatDateTimeOnDevice(device?.last_restarted_at, device?.timezone)
    : device?.boot_time
      ? formatDateTimeOnDevice(device?.boot_time * 1000, device?.timezone)
      : undefined;
  const bootRows: DeviceInfoRow[] = [
    { label: 'Last Boot', value: lastBoot },
    { label: 'Uptime', value: formatUptime(uptimeSeconds) },
    { label: 'Timezone', value: device?.timezone },
    { label: 'Current User', value: device?.logged_in_username },
    {
      label: 'Enrolled',
      value: device?.last_enrolled_at ? formatDateTimeOnDevice(device?.last_enrolled_at, device?.timezone) : undefined,
    },
  ];
  const hasBoot = hasDeviceInfo(bootRows);

  // MANAGEMENT — Fleet team + labels (host grouping from the Fleet host payload).
  const managementRows: DeviceInfoRow[] = [
    { label: 'Fleet Team', value: device?.fleetTeamName },
    { label: 'Labels', value: device?.fleetLabels?.length ? device.fleetLabels.join(', ') : undefined },
  ];
  const hasManagement = hasDeviceInfo(managementRows);

  // While the device is read every section is drawn (Fleet devices carry a team), each card its own skeleton with
  // the rows the loaded card draws.
  const showOs = loading || hasOs;
  const showBoot = loading || hasBoot;
  const showManagement = loading || hasManagement;

  if (!loading && !hasOs && !hasBoot && !hasManagement) {
    if (device?.sources?.fleet === 'skipped-no-access') {
      return <TabAdminOnlyEmptyState icon={<TerminalMonitorIcon />} />;
    }
    if (device?.sources?.fleet === 'skipped-pending') {
      return <TabDeployingEmptyState icon={<TerminalMonitorIcon />} section="OS" />;
    }
    return <OsEmptyState />;
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      {/* The unstable notice of the OS updates below; no room is held for one, most devices have none. */}
      <div ref={setNoticeSlot} className="empty:hidden" />
      <div className="grid grid-cols-1 gap-[var(--spacing-system-l)] content-lg:grid-cols-3">
        {showOs && (
          <Section title="Operating System">
            <InfoCard
              className="flex-1"
              data={
                loading
                  ? EMPTY_CARD
                  : {
                      title: osTitle || 'Operating System',
                      // The subtitle row is in both forms: a device with no code name shows the empty mark.
                      subtitle: osSubtitle || EMPTY_VALUE,
                      items: deviceInfoItems(osRows),
                    }
              }
              skeleton={{ rows: labelsOf(osRows), subtitle: true }}
            />
          </Section>
        )}

        {showBoot && (
          <Section title="Boot & Time">
            <InfoCard
              className="flex-1"
              data={loading ? EMPTY_CARD : { title: BOOT_TITLE, items: deviceInfoItems(bootRows) }}
              skeleton={{ rows: labelsOf(bootRows), title: BOOT_TITLE }}
            />
          </Section>
        )}
      </div>

      {showManagement && (
        <div className="grid grid-cols-1 gap-[var(--spacing-system-l)] content-lg:grid-cols-3">
          <Section title="Management">
            <InfoCard
              data={loading ? EMPTY_CARD : { title: MANAGEMENT_TITLE, items: deviceInfoItems(managementRows) }}
              skeleton={{ rows: labelsOf(managementRows), title: MANAGEMENT_TITLE }}
            />
          </Section>
        </div>
      )}

      <OsTabUpdates device={loading ? null : device} noticeSlot={noticeSlot} />
    </div>
  );
}
