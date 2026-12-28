import { describe, expect, it, vi } from 'vitest';
import { OsRebootPending, OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { deviceOsUnderWay } from './use-device-os-updates-refresh';

vi.mock('react-relay', () => ({ fetchQuery: vi.fn(), useRelayEnvironment: vi.fn() }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));

const { INSTALLED, INSTALLING, NOT_INSTALLED, RESTART_PENDING } = OsUpdateOnDeviceStatus;

describe('deviceOsUnderWay', () => {
  it('is under way while an install runs', () => {
    expect(deviceOsUnderWay({ statuses: [INSTALLED, INSTALLING], rebootPending: OsRebootPending.NO })).toBe(true);
  });

  it("waits for the device's restart flag to catch up with an update that needs a restart", () => {
    expect(deviceOsUnderWay({ statuses: [RESTART_PENDING], rebootPending: OsRebootPending.NO })).toBe(true);
    expect(deviceOsUnderWay({ statuses: [RESTART_PENDING], rebootPending: null })).toBe(true);
  });

  it('is settled once the device says it waits for a restart', () => {
    expect(deviceOsUnderWay({ statuses: [RESTART_PENDING], rebootPending: OsRebootPending.YES })).toBe(false);
  });

  it('is settled with nothing running', () => {
    expect(deviceOsUnderWay({ statuses: [INSTALLED, NOT_INSTALLED], rebootPending: OsRebootPending.NO })).toBe(false);
    expect(deviceOsUnderWay({ statuses: [], rebootPending: undefined })).toBe(false);
  });
});
