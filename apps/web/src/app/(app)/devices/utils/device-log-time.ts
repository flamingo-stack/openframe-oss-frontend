import type { DateRange } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { startOfDay, subDays } from 'date-fns';
import { dateRangeToInstantBounds } from '@/lib/date-filter-params';
import { type Instant, parseInstant, toInstant } from '@/lib/graphql-scalars';

// --- The range control ---

export const DEVICE_LOG_RANGES = ['1h', '24h', '7d', 'custom'] as const;
export type DeviceLogRange = (typeof DEVICE_LOG_RANGES)[number];
export type DeviceLogPreset = Exclude<DeviceLogRange, 'custom'>;

export const DEVICE_LOG_RANGE_LABELS: Record<DeviceLogRange, string> = {
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  custom: 'Custom range',
};

export const DEFAULT_DEVICE_LOG_RANGE: DeviceLogPreset = '24h';

/** `DeviceLogFilterInput`: `from`..`to` may span at most 30 days (`DeviceLogService.MAX_RANGE`). */
const MAX_RANGE_DAYS = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_RANGE_MS = MAX_RANGE_DAYS * DAY_MS;
const PRESET_MS: Record<DeviceLogPreset, number> = {
  '1h': HOUR_MS,
  '24h': DAY_MS,
  '7d': 7 * DAY_MS,
};

export function isDeviceLogRange(value: string): value is DeviceLogRange {
  return (DEVICE_LOG_RANGES as readonly string[]).includes(value);
}

/**
 * `from`/`to` for the filter: a preset counts back from the anchor; custom covers the picked local
 * days, and custom with no days picked yet reads as `fallback`, the surface's default preset.
 */
export function deviceLogRangeBounds(
  range: DeviceLogRange,
  custom: DateRange | undefined,
  anchorMs: number,
  fallback: DeviceLogPreset = DEFAULT_DEVICE_LOG_RANGE,
): InstantBounds {
  if (range !== 'custom') return presetBounds(range, anchorMs);
  return custom ? clampToMaxRange(dateRangeToInstantBounds(custom)) : presetBounds(fallback, anchorMs);
}

type InstantBounds = { from?: Instant; to?: Instant };

/** Thirty picked local days are thirty days and an hour across a DST end, which the API rejects; the start moves in by that hour. */
function clampToMaxRange(bounds: InstantBounds): InstantBounds {
  const fromMs = bounds.from === undefined ? undefined : parseInstant(bounds.from)?.getTime();
  const toMs = bounds.to === undefined ? undefined : parseInstant(bounds.to)?.getTime();
  if (fromMs === undefined || toMs === undefined || toMs - fromMs <= MAX_RANGE_MS) return bounds;
  return { from: toInstant(new Date(toMs - MAX_RANGE_MS)), to: bounds.to };
}

function presetBounds(preset: DeviceLogPreset, anchorMs: number): { from: Instant } {
  return { from: toInstant(new Date(anchorMs - PRESET_MS[preset])) };
}

/** The custom picker's selectable days: the 30 ending on the anchor's. */
export function deviceLogPickerBounds(anchorMs: number): { fromDate: Date; toDate: Date } {
  const today = new Date(anchorMs);
  return { fromDate: startOfDay(subDays(today, MAX_RANGE_DAYS - 1)), toDate: today };
}

// --- The lines ---

/** The cursor is the line's timestamp, so lines sharing one get a suffix to stay unique as row ids. */
export function uniqueRowKeys(cursors: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return cursors.map(cursor => {
    const repeat = seen.get(cursor) ?? 0;
    seen.set(cursor, repeat + 1);
    return repeat === 0 ? cursor : `${cursor}#${repeat}`;
  });
}
