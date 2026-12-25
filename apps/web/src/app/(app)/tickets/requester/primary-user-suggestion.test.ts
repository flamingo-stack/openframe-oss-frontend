/** New ticket's suggestions from the primary user of a device (17tkuw6e7w4, prototype tab 9). */
import { describe, expect, it } from 'vitest';
import {
  devicesSuggestionLine,
  devicesToSuggest,
  mismatchWarning,
  type PickedDeviceUse,
  personToSuggest,
  type SuggestedDevice,
} from './primary-user-suggestion';
import type { PersonOption } from './requester-form';

const priya: PersonOption = { value: 'p-priya', label: 'Priya Shah', customers: [] };
const kai = { value: 'p-kai' };

const laptop: SuggestedDevice = { machineId: 'm-1', name: 'NW-LT-0455', organizationId: 'org-nw' };
const desktop: SuggestedDevice = { machineId: 'm-2', name: 'NW-WS-040', organizationId: 'org-nw' };
const elsewhere: SuggestedDevice = { machineId: 'm-3', name: 'CT-LT-01', organizationId: 'org-ct' };

const priyasLaptop: PickedDeviceUse = { name: 'NW-LT-0455', use: 'PRIMARY_USER', primaryUser: priya };
const kiosk: PickedDeviceUse = { name: 'NW-KIOSK', use: 'SHARED', primaryUser: null };

describe('devicesToSuggest', () => {
  it("suggests the person's devices at the ticket's customer", () => {
    expect(devicesToSuggest([laptop, elsewhere, desktop], 'org-nw', null)).toEqual([laptop, desktop]);
  });

  it('suggests nothing once a device is picked, or while the ticket has no customer', () => {
    expect(devicesToSuggest([laptop], 'org-nw', 'm-9')).toEqual([]);
    expect(devicesToSuggest([laptop], null, null)).toEqual([]);
  });
});

describe('personToSuggest', () => {
  it("suggests the device's primary user", () => {
    expect(personToSuggest(priyasLaptop)).toBe(priya);
  });

  it('suggests nobody for a shared device or a device with no primary user', () => {
    expect(personToSuggest({ ...kiosk, primaryUser: priya })).toBeNull();
    expect(personToSuggest({ name: 'NW-LT-9', use: 'SPARE', primaryUser: null })).toBeNull();
    expect(personToSuggest(null)).toBeNull();
  });
});

describe('mismatchWarning', () => {
  it("warns, without blocking, when the requester is not the device's primary user", () => {
    expect(mismatchWarning(priyasLaptop, kai)).toBe(
      'Priya Shah is the primary user of NW-LT-0455. You can still save.',
    );
  });

  it('is quiet for the primary user, a shared device, and a device nobody owns', () => {
    expect(mismatchWarning(priyasLaptop, { value: 'p-priya' })).toBeNull();
    expect(mismatchWarning({ ...kiosk, primaryUser: priya }, kai)).toBeNull();
    expect(mismatchWarning({ name: 'NW-LT-9', use: 'SPARE', primaryUser: null }, kai)).toBeNull();
    expect(mismatchWarning(priyasLaptop, null)).toBeNull();
  });
});

describe('devicesSuggestionLine', () => {
  it('names an only device, counts several, and says nothing for none', () => {
    expect(devicesSuggestionLine('Priya Shah', [laptop])).toBe("NW-LT-0455 is Priya Shah's only device here.");
    expect(devicesSuggestionLine('Priya Shah', [laptop, desktop])).toBe(
      'Priya Shah is the primary user of 2 devices here.',
    );
    expect(devicesSuggestionLine('Priya Shah', [])).toBeNull();
  });
});
