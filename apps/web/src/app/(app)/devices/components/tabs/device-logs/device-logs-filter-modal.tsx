'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Autocomplete,
  type AutocompleteOption,
  Button,
  Label,
  LoadingWhen,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useId, useState } from 'react';
import { DeviceFilter } from '@/app/(app)/settings/troubleshooting/components/device-filter';
import { TROUBLESHOOTING_PICK_LIMIT } from '@/app/(app)/settings/troubleshooting/utils/troubleshooting-params';
import { OrganizationFilter } from '@/app/(app)/tickets/components/organization-filter';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { DeviceLogPicks } from '../../../hooks/use-device-log-filters';
import { DEVICE_LOG_LEVEL_OPTIONS } from '../../../utils/device-log-level';
import { type DeviceLogPreset, deviceLogPickerBounds } from '../../../utils/device-log-time';
import { DeviceLogRangeSelect } from './device-log-range-select';

/** Everything the modal applies at once. A device's own list has no customers and no devices to pick. */
export interface DeviceLogsModalPicks extends DeviceLogPicks {
  /** organizationIds; empty = every customer. */
  customers: string[];
  /** machineIds; empty = every device. */
  devices: string[];
}

/** What a list spanning several devices is narrowed to, by name. A device's own list has none. */
export interface DeviceLogsScope {
  /** Whether customers can be picked; `loading` keeps the field's place with its skeleton. */
  customerFilter: FeatureFlagGate;
  customers: AutocompleteOption[];
  devices: AutocompleteOption[];
}

interface DeviceLogsFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The filters in effect, which the fields open with. */
  applied: DeviceLogsModalPicks;
  scope?: DeviceLogsScope;
  defaultRange: DeviceLogPreset;
  /** When the modal was opened: the custom range offers the days up to it. */
  openedAt: number;
  /** Every filter in one call: sequential URL writes would clobber each other. */
  onApply: (picks: DeviceLogsModalPicks) => void;
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[var(--spacing-system-xsf)]">
      <Label id={labelId} variant="large">
        {label}
      </Label>
      {children}
    </div>
  );
}

/**
 * The filters of a device-log list, opened from the button beside its search: customers and devices (Troubleshooting
 * only), the time range and the levels. Picks are the modal's own until Apply; Reset puts the filters back at once and
 * leaves the search text, which is not one of its fields.
 */
export function DeviceLogsFilterModal({
  isOpen,
  onClose,
  applied,
  scope,
  defaultRange,
  openedAt,
  onApply,
}: DeviceLogsFilterModalProps) {
  const [picks, setPicks] = useState(applied);
  const pick = (next: Partial<DeviceLogsModalPicks>) => setPicks(previous => ({ ...previous, ...next }));

  // Seeded on the open transition, during render (as the Tickets modal): an effect would paint the last picks once.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setPicks(applied);
  }

  const applyAndClose = (next: DeviceLogsModalPicks) => {
    onApply(next);
    onClose();
  };

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Logs"
      // A scrolling body: with the phone keyboard up the fields are taller than the room above it.
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button
            variant="outline"
            className="h-11 flex-1"
            onClick={() =>
              applyAndClose({ customers: [], devices: [], levels: [], range: defaultRange, customRange: undefined })
            }
          >
            Reset Filters
          </Button>
          <Button variant="accent" className="h-11 flex-1" onClick={() => applyAndClose(picks)}>
            Apply Filters
          </Button>
        </>
      }
    >
      {scope && scope.customerFilter !== 'off' && (
        <FilterField label="Customer">
          {/* Until the flag answers, the picker draws its own skeleton in the loading scope. */}
          <LoadingWhen loading={scope.customerFilter === 'loading'}>
            <OrganizationFilter
              value={picks.customers}
              onChange={customers => pick({ customers })}
              selectedOptions={scope.customers}
              maxItems={TROUBLESHOOTING_PICK_LIMIT}
            />
          </LoadingWhen>
        </FilterField>
      )}
      {scope && (
        <FilterField label="Device">
          <DeviceFilter
            value={picks.devices}
            onChange={devices => pick({ devices })}
            // The picked customers' devices only, before Apply too.
            organizationIds={picks.customers.length > 0 ? picks.customers : undefined}
            selectedOptions={scope.devices}
          />
        </FilterField>
      )}
      <FilterField label="Time Range">
        <DeviceLogRangeSelect
          range={picks.range}
          onRangeChange={range => pick({ range })}
          customRange={picks.customRange}
          onCustomRangeChange={customRange => pick({ customRange })}
          pickerBounds={deviceLogPickerBounds(openedAt)}
        />
      </FilterField>
      <FilterField label="Level">
        <Autocomplete
          multiple
          options={DEVICE_LOG_LEVEL_OPTIONS}
          value={[...picks.levels]}
          onChange={levels => pick({ levels })}
          placeholder="Show All Levels"
          startAdornment={<Filter02Icon className="size-6 text-ods-text-secondary" />}
        />
      </FilterField>
    </SimpleModal>
  );
}
