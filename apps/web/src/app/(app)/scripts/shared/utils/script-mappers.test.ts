import { describe, expect, it } from 'vitest';
import { platformsToEnums, platformsToIds } from './script-mappers';

describe('platformsToEnums', () => {
  it('maps the script platform ids, darwin included', () => {
    expect(platformsToEnums(['windows', 'darwin'])).toEqual(['WINDOWS', 'MAC_OS']);
  });

  it('drops the phone platforms OsType also has: a script filter rejects them', () => {
    expect(platformsToEnums(['ios', 'ipados', 'android'])).toEqual([]);
    expect(platformsToEnums(['windows', 'android'])).toEqual(['WINDOWS']);
  });

  it('drops an id this schema has no platform for', () => {
    expect(platformsToEnums(['linux', 'mac_os'])).toEqual([]);
  });
});

describe('platformsToIds', () => {
  it('maps the systems a script runs on, and drops the phone platforms', () => {
    expect(platformsToIds(['WINDOWS', 'MAC_OS', 'IOS', 'ANDROID'])).toEqual(['windows', 'darwin']);
  });
});
