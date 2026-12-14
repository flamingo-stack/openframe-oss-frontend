'use client';

import { NotFoundError, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import {
  type DeviceSelectionMode,
  DeviceSelectionModeRadio,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { NO_ITEMS } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { routes } from '@/lib/routes';
import { platformsToIds } from '../../shared/utils/script-mappers';
import type { ScheduleDevicesSettingsData } from '../types/schedule-detail.types';
import { formatScheduleStartAt, repeatToLabel } from '../utils/schedule-timing';
import { ScheduleInfoBarFromData } from './schedule-info-bar';

const PAGE_TITLE = 'Schedule Devices';

/** The page's frame, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

interface ScheduleDevicesFrameProps {
  scheduleId: string;
  /** The schedule's settings; null before they land, when every part draws its own loading state in the scope. */
  schedule: ScheduleDevicesSettingsData | null;
  actions: PageActionButton[];
  /** The mode marked on the radio; none before the settings land. */
  selectionMode: DeviceSelectionMode | '';
  onModeChange?: (mode: DeviceSelectionMode) => void;
  modeLocked: boolean;
  /** The picker half for the mode. */
  children: ReactNode;
}

/**
 * The page around the picker, one frame for both forms: the title, a working Back, the info bar and the mode radio.
 * Before the settings land (`schedule` null, the boundary's fallback) the info bar draws its own skeleton in the
 * scope, the radio is locked with nothing marked and the finish button is a placeholder (`loadingActions`).
 *
 * The info bar and the radio are rendered HERE, not inside the halves. Each mode is its own data island, so switching
 * unmounts one subtree and mounts the other; anything drawn inside goes with it, and a remounted radio restarts its own
 * transitions — the control you just clicked blinks. Above the swap, it simply stays put.
 */
export function ScheduleDevicesFrame({
  scheduleId,
  schedule,
  actions,
  selectionMode,
  onModeChange,
  modeLocked,
  children,
}: ScheduleDevicesFrameProps) {
  const handleBack = useSafeBack(routes.scripts.schedules.details(scheduleId));
  const start = schedule ? formatScheduleStartAt(schedule.startAt, schedule.timeReference) : null;
  return (
    <PageLayout
      title={PAGE_TITLE}
      backButton={{ label: 'Back', onClick: handleBack }}
      actions={actions}
      loadingActions={!schedule}
      actionsVariant="primary-buttons"
      className={PAGE_CLASS}
    >
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        <ScheduleInfoBarFromData
          name={schedule?.name ?? ''}
          note={schedule?.description ?? ''}
          date={start?.date ?? ''}
          time={start?.time ?? ''}
          repeat={schedule ? repeatToLabel(schedule.repeat) : ''}
          platforms={schedule ? platformsToIds(schedule.supportedPlatforms) : NO_ITEMS}
          trigger={schedule?.trigger}
          timeReference={schedule?.timeReference}
        />
        <DeviceSelectionModeRadio value={selectionMode} onChange={onModeChange} disabled={modeLocked} />
        {children}
      </div>
    </PageLayout>
  );
}

/**
 * The page for a schedule that is not there: the error under the page's title, so the header keeps its section and
 * crumb (CU-17tkuw6egnj). Back's way out is the schedules list, not the missing schedule's page.
 */
export function ScheduleDevicesMissing() {
  return (
    <PageLoadFailure title={PAGE_TITLE} listHref={routes.scripts.schedules.list} className={PAGE_CLASS}>
      <NotFoundError message="Schedule not found" />
    </PageLoadFailure>
  );
}
