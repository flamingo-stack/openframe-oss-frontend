import type { DateRange } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { startOfDay, subDays } from 'date-fns';
import { dateRangeToInstantBounds } from '@/lib/date-filter-params';
import { formatDate } from '@/lib/format-date';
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

const WINDOW_TEXT: Record<DeviceLogPreset, string> = {
  '1h': 'Logs from the last hour',
  '24h': 'Logs from the last 24 hours',
  '7d': 'Logs from the last 7 days',
};

/**
 * The time window in words, from the bounds that are asked for (`deviceLogRangeBounds`), so days the API's limit cut
 * off are not named: `label` for the filter chip, `text` for the line over the table. `null` bounds are the server's
 * markup: the days are written in the viewer's locale and zone, which only the browser knows.
 */
export function deviceLogWindow(
  range: DeviceLogRange,
  bounds: { from?: Instant | null; to?: Instant | null } | null,
): { label: string; text: string } {
  if (range !== 'custom') return { label: DEVICE_LOG_RANGE_LABELS[range], text: WINDOW_TEXT[range] };
  if (!bounds) return { label: DEVICE_LOG_RANGE_LABELS.custom, text: 'Logs from a custom range' };
  const to = formatDate(bounds.to);
  // Only a hand-written link has an end and no start.
  if (bounds.from == null) return { label: `Up to ${to}`, text: `Logs up to ${to}` };
  const from = formatDate(bounds.from);
  if (from === to) return { label: from, text: `Logs for ${from}` };
  return { label: `${from} – ${to}`, text: `Logs from ${from} to ${to}` };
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
