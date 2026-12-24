import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { DeviceLogLevel } from '@/generated/schema-enums';

type TagVariant = NonNullable<TagProps['variant']>;

/** The order they are offered in, lowest severity first. */
export const DEVICE_LOG_LEVELS: readonly DeviceLogLevel[] = [
  DeviceLogLevel.DEBUG,
  DeviceLogLevel.INFO,
  DeviceLogLevel.WARN,
  DeviceLogLevel.ERROR,
];

/** The levels as a filter's options: the Level column's funnel and the filter modal's field offer the same list. */
export const DEVICE_LOG_LEVEL_OPTIONS = DEVICE_LOG_LEVELS.map(level => ({ id: level, label: level, value: level }));

const LEVEL_VARIANT: Record<DeviceLogLevel, TagVariant> = {
  [DeviceLogLevel.DEBUG]: 'outline',
  [DeviceLogLevel.INFO]: 'grey',
  [DeviceLogLevel.WARN]: 'warning',
  [DeviceLogLevel.ERROR]: 'error',
};

export function isDeviceLogLevel(value: string): value is DeviceLogLevel {
  return Object.hasOwn(LEVEL_VARIANT, value);
}

/**
 * Level picks as the filter holds them, whichever control they come from (the Level column's funnel, the filter modal,
 * a link): known levels, each once. None picked is every level, and so is all of them: written and read as none, so
 * "everything" is one state, with no chip and no count.
 */
export function deviceLogLevelPicks(values: readonly string[]): DeviceLogLevel[] {
  const levels = [...new Set(values.filter(isDeviceLogLevel))];
  return levels.length === DEVICE_LOG_LEVELS.length ? [] : levels;
}

/** `DeviceLogEntry.level` is a free string, in any case; anything outside the enum reads as INFO. */
export function normalizeDeviceLogLevel(level: string): DeviceLogLevel {
  const upper = level.trim().toUpperCase();
  return isDeviceLogLevel(upper) ? upper : DeviceLogLevel.INFO;
}

export function deviceLogLevelVariant(level: string): TagVariant {
  return LEVEL_VARIANT[normalizeDeviceLogLevel(level)];
}
