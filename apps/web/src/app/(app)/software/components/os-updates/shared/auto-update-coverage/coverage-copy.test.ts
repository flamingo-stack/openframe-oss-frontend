import { describe, expect, it } from 'vitest';
import { type CoverageCounts, coverageCopy } from './coverage-copy';

const counts = (over: Partial<CoverageCounts>): CoverageCounts => ({
  deviceCount: 40,
  enabledPolicyDeviceCount: 31,
  disabledPolicyDeviceCount: 0,
  noPolicyDeviceCount: 7,
  notManageableDeviceCount: 2,
  ...over,
});

const line = (copy: ReturnType<typeof coverageCopy>) =>
  copy ? `${copy.lead}[${copy.link?.label ?? ''}]${copy.tail}` : null;

describe('coverageCopy on OS & Updates', () => {
  it('names the devices out of a policy as the link (U1)', () => {
    expect(line(coverageCopy('updates', counts({})))).toBe(
      "Auto-update is on for 31 of 40 devices. [7 aren't in any policy], and OpenFrame can't manage 2.",
    );
    expect(coverageCopy('updates', counts({}))?.link?.target).toBe('devices');
  });

  it('sends an all-off tenant to Settings (U1b)', () => {
    const copy = coverageCopy('updates', counts({ enabledPolicyDeviceCount: 0, noPolicyDeviceCount: 38 }));
    expect(line(copy)).toBe('Auto-update is off for all 40 devices. [Turn it on in Settings.]');
    expect(copy?.link?.target).toBe('settings');
  });

  it('links the devices that stay out once every other one is on (U1f2)', () => {
    expect(line(coverageCopy('updates', counts({ enabledPolicyDeviceCount: 38, noPolicyDeviceCount: 0 })))).toBe(
      'Auto-update is on for 38 of 40 devices. [2 stay out.]',
    );
  });

  it('says nothing to link when every device is on', () => {
    const copy = coverageCopy(
      'updates',
      counts({ enabledPolicyDeviceCount: 40, noPolicyDeviceCount: 0, notManageableDeviceCount: 0 }),
    );
    expect(line(copy)).toBe('Auto-update is on for all 40 devices.[]');
  });

  it('names a policy that is off too', () => {
    expect(line(coverageCopy('updates', counts({ disabledPolicyDeviceCount: 5, notManageableDeviceCount: 0 })))).toBe(
      "Auto-update is on for 31 of 40 devices. [7 aren't in any policy, 5 are in a policy that is off].",
    );
  });
});

describe('coverageCopy on Settings', () => {
  it('counts and offers View Devices (P1)', () => {
    expect(line(coverageCopy('settings', counts({})))).toBe(
      "Auto-update is on for 31 of 40 devices. 7 aren't in any policy, and OpenFrame can't manage 2 more. [View Devices]",
    );
  });

  it('says no device is in a policy yet (P1e)', () => {
    expect(line(coverageCopy('settings', counts({ enabledPolicyDeviceCount: 0, noPolicyDeviceCount: 38 })))).toBe(
      "No device is in a policy yet, so none of the 40 devices has auto-update. OpenFrame can't manage 2 of them. [View Devices]",
    );
  });

  it('reads a tenant whose devices are all in a policy that is off as off, not as no policies', () => {
    expect(
      line(
        coverageCopy(
          'settings',
          counts({ enabledPolicyDeviceCount: 0, disabledPolicyDeviceCount: 38, noPolicyDeviceCount: 0 }),
        ),
      ),
    ).toBe(
      "Auto-update is off for all 40 devices. 38 are in a policy that is off, and OpenFrame can't manage 2 more. [View Devices]",
    );
  });

  it('drops View Devices when every device is on', () => {
    const copy = coverageCopy(
      'settings',
      counts({ enabledPolicyDeviceCount: 40, noPolicyDeviceCount: 0, notManageableDeviceCount: 0 }),
    );
    expect(line(copy)).toBe('Auto-update is on for all 40 devices.[]');
  });
});

describe('coverageCopy with nothing to say', () => {
  it('is null without a Windows device OpenFrame can manage', () => {
    expect(coverageCopy('updates', counts({ deviceCount: 0 }))).toBeNull();
    expect(coverageCopy('settings', counts({ deviceCount: 2, notManageableDeviceCount: 2 }))).toBeNull();
  });
});
