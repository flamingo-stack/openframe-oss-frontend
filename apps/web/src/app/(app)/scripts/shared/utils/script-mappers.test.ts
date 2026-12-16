import { describe, expect, it } from 'vitest';
import { platformsToEnums, platformsToIds } from './script-mappers';

describe('platformsToEnums', () => {
  it('maps the script platform ids, darwin included', () => {
    expect(platformsToEnums(['windows', 'darwin'])).toEqual(['WINDOWS', 'MAC_OS']);
  });

  it('drops an id this schema has no platform for', () => {
    expect(platformsToEnums(['linux', 'mac_os'])).toEqual([]);
  });
});

describe('platformsToIds', () => {
  it('maps the systems a script runs on', () => {
    expect(platformsToIds(['WINDOWS', 'MAC_OS'])).toEqual(['windows', 'darwin']);
  });
});
