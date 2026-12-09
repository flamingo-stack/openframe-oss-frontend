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
import { AUDIT_TIME_LABELS, AUDIT_TIMES, type AuditTime, isAuditTime } from '../lib/audit-filters';

interface AuditTimeSelectProps {
  time: AuditTime;
  onTimeChange: (time: AuditTime) => void;
  customRange: DateRange | undefined;
  onCustomRangeChange: (range: DateRange | undefined) => void;
  /** The days a custom range may cover: the last 92 days, today included. */
  pickerBounds: { fromDate: Date; toDate: Date };
}

/**
 * The audit list's Time filter: one window at a time (the last 24 hours, 7, 30 or 92 days, or a custom range of days
 * within the last 92), the last 92 days by default. A fragment: the toolbar decides how the two share its line.
 */
export function AuditTimeSelect({
  time,
  onTimeChange,
  customRange,
  onCustomRangeChange,
  pickerBounds,
}: AuditTimeSelectProps) {
  return (
    <>
      <Select value={time} onValueChange={value => isAuditTime(value) && onTimeChange(value)}>
        <SelectTrigger aria-label="Time" className="w-full content-md:w-[200px]">
          <SelectValue>{AUDIT_TIME_LABELS[time]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {AUDIT_TIMES.map(choice => (
            <SelectItem key={choice} value={choice}>
              {AUDIT_TIME_LABELS[choice]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {time === 'custom' && (
        <DatePicker
          mode="range"
          value={customRange}
          onChange={onCustomRangeChange}
          fromDate={pickerBounds.fromDate}
          toDate={pickerBounds.toDate}
          placeholder="Select dates"
          className="w-full content-md:w-[290px]"
        />
      )}
    </>
  );
}
