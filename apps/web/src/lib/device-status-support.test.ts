// Pins who knows that the backend's device status enum has MANAGED: a SaaS tenant from the start, without asking and
// whatever the tab stored (CU-17tkuw6g5tv); a self-hosted tenant only once it is told.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isManagedStatusSupported,
  isManagedStatusSupportKnown,
  setManagedStatusSupported,
  storeManagedStatusSupport,
} from './device-status-support';

const { mode } = vi.hoisted(() => ({ mode: { saas: true } }));

vi.mock('./app-mode', () => ({ isSaasTenantMode: () => mode.saas }));

beforeEach(() => {
  setManagedStatusSupported(null);
});

afterEach(() => {
  setManagedStatusSupported(null);
  sessionStorage.clear();
});

describe('whether the backend has the MANAGED status', () => {
  it('is known on SaaS before anything is asked, also in a tab that stored "no" from an earlier release', () => {
    mode.saas = true;
    storeManagedStatusSupport(false);
    expect(isManagedStatusSupportKnown()).toBe(true);
    expect(isManagedStatusSupported()).toBe(true);
  });

  it('is unknown on a self-hosted tenant until the probe answers, and reads as not supported meanwhile', () => {
    mode.saas = false;
    expect(isManagedStatusSupportKnown()).toBe(false);
    expect(isManagedStatusSupported()).toBe(false);

    setManagedStatusSupported(true);
    expect(isManagedStatusSupportKnown()).toBe(true);
    expect(isManagedStatusSupported()).toBe(true);
  });
});
