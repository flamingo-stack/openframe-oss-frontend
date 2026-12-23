import { describe, expect, it } from 'vitest';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { deviceStatusNote, deviceStatusTag, manageabilityReason } from './os-update-presentation';

describe('deviceStatusTag', () => {
  it('reads Skipped where a skipped update is not installed', () => {
    expect(deviceStatusTag(OsUpdateOnDeviceStatus.NOT_INSTALLED, true)).toEqual({ label: 'Skipped', variant: 'grey' });
    expect(deviceStatusTag(OsUpdateOnDeviceStatus.NOT_INSTALLED).label).toBe('Not installed');
  });

  it('keeps the status of a device a skipped update already reached', () => {
    expect(deviceStatusTag(OsUpdateOnDeviceStatus.INSTALLED, true).label).toBe('Installed');
    expect(deviceStatusTag(OsUpdateOnDeviceStatus.FAILED, true).label).toBe('Failed');
  });
});

describe('deviceStatusNote', () => {
  const failed = (failedInstallCount: number, lastInstallErrorCode: string | null = null) =>
    deviceStatusNote({ status: OsUpdateOnDeviceStatus.FAILED, lastInstallErrorCode, failedInstallCount });

  it('says how often an install failed in a row, from the second time on', () => {
    expect(failed(0)).toBeNull();
    expect(failed(1)).toBeNull();
    expect(failed(2)).toBe('Failed twice');
    expect(failed(5)).toBe('Failed 5 times');
  });

  it('keeps the error code beside the count', () => {
    expect(failed(1, '0x80070643')).toBe('Error 0x80070643');
    expect(failed(2, '0x80070643')).toBe('Failed twice · Error 0x80070643');
  });
});

describe('manageabilityReason', () => {
  /** What the agent can send (`NotManageableReason` in openframe-client), and the backend's own. */
  const REASONS = [
    'UNREADABLE',
    'UNSUPPORTED_EDITION',
    'UNSUPPORTED_VERSION',
    'WRITE_FILTER',
    'WSUS',
    'GROUP_POLICY',
    'MDM',
    'CONFIG_MGR',
    'UPDATE_SERVICE_DISABLED',
    'BITLOCKER_PRE_BOOT_INPUT',
    'AGENT_CANNOT_INSTALL',
  ];

  it.each(REASONS)('words %s itself', reason => {
    expect(manageabilityReason(reason).advice).not.toBe(manageabilityReason('SOMETHING_NEW').advice);
  });

  it('words a reason it does not know from its name', () => {
    expect(manageabilityReason('SOMETHING_NEW').why).toBe('Something new');
  });
});
