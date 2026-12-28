'use client';

import {
  DatePicker,
  type DateRange,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { DEVICE_LOG_RANGE_LABELS, DEVICE_LOG_RANGES, type DeviceLogRange } from '../../../utils/device-log-time';

interface DeviceLogRangeSelectProps {
  range: DeviceLogRange;
  onRangeChange: (range: DeviceLogRange) => void;
  customRange: DateRange | undefined;
  onCustomRangeChange: (range: DateRange | undefined) => void;
  pickerBounds: { fromDate: Date; toDate: Date };
}

/** The range presets, and the day picker a custom range adds under them. A fragment: the caller's field stacks them. */
export function DeviceLogRangeSelect({
  range,
  onRangeChange,
  customRange,
  onCustomRangeChange,
  pickerBounds,
}: DeviceLogRangeSelectProps) {
  return (
    <>
      <Select value={range} onValueChange={value => onRangeChange(value as DeviceLogRange)}>
        <SelectTrigger aria-label="Time range" className="w-full bg-ods-card">
          <SelectValue>{DEVICE_LOG_RANGE_LABELS[range]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {DEVICE_LOG_RANGES.map(preset => (
            <SelectItem key={preset} value={preset}>
              {DEVICE_LOG_RANGE_LABELS[preset]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {range === 'custom' && (
        <DatePicker
          mode="range"
          value={customRange}
          onChange={onCustomRangeChange}
          fromDate={pickerBounds.fromDate}
          toDate={pickerBounds.toDate}
          placeholder="Select dates"
        />
      )}
    </>
  );
}
