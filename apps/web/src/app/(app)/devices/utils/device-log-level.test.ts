import { describe, expect, it } from 'vitest';
import { DEVICE_LOG_LEVELS, deviceLogLevelPicks } from './device-log-level';

describe('deviceLogLevelPicks', () => {
  it('keeps the known levels, each once, in the order given', () => {
    expect(deviceLogLevelPicks(['WARN', 'ERROR', 'WARN', 'TRACE', 'error'])).toEqual(['WARN', 'ERROR']);
  });

  it('reads all four levels as none: the same list, with no chip and no count', () => {
    expect(deviceLogLevelPicks(DEVICE_LOG_LEVELS)).toEqual([]);
    expect(deviceLogLevelPicks([])).toEqual([]);
  });
});
