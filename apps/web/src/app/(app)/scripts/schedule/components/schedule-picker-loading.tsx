'use client';

import type { DeviceSelectionMode } from '@flamingo-stack/openframe-frontend-core/components/features';
import { NO_ITEMS, noop } from '@/app/components/shared';
import { DEVICE_PICKER_TABLE_KEY, DevicePicker } from '@/app/components/shared/device-selector/device-picker';
import { DEVICE_PICKER_PAGE_SIZE } from '@/app/components/shared/device-selector/picker-narrowing';
import { EMPTY_SCHEDULE_CRITERIA } from '../utils/schedule-criteria';
import { ScheduleCriteriaFields } from './schedule-criteria-fields';

/**
 * The picker half while its devices load: the real `DeviceSelector` both halves
 * draw, in its loading state for the mode being loaded, locked, with the
 * criteria fields drawing their own skeleton.
 */
export function SchedulePickerLoading({ mode }: { mode: DeviceSelectionMode }) {
  return (
    <DevicePicker
      // The key of the picker this stands in for: the loading rows are drawn in the layout it will load with.
      tableStorageKey={
        mode === 'criteria' ? DEVICE_PICKER_TABLE_KEY.scheduleCriteria : DEVICE_PICKER_TABLE_KEY.schedule
      }
      devices={NO_ITEMS}
      loading
      // One picker page of rows, the page the halves read first; the fallback around it already announces itself.
      skeletonRows={DEVICE_PICKER_PAGE_SIZE}
      loadingRegion={false}
      disabled
      showSelectionModeRadio={false}
      selectionMode={mode}
      criteriaContent={
        mode === 'criteria' ? (
          <ScheduleCriteriaFields criteria={EMPTY_SCHEDULE_CRITERIA} onChange={noop} deviceFilters={undefined} />
        ) : undefined
      }
    />
  );
}
