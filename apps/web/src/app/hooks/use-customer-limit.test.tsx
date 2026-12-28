// Whether the person is limited to some customers (RBAC customer scope, CU-17tkuw6b742): everything the UI does
// differently for them asks here, so with either flag off nobody may read as limited.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY_CUSTOMER_REASON, needsPermissionReason } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { everythingBut, limitedTo, type TestPerson } from './permission-gate.fixtures';
import { useCustomerLimit, useOwnCustomerIds } from './use-customer-limit';
import { useEveryCustomerRequirement } from './use-every-customer-requirement';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const flags = vi.hoisted((): Record<string, FeatureFlagGate> => ({}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('./use-feature-flag', () => ({ useFeatureFlagGate: (name: string) => flags[name] ?? 'off' }));

let root: Root;

function read<T>(hook: () => T): T {
  let value: T | undefined;
  function Probe() {
    value = hook();
    return null;
  }
  act(() => root.render(<Probe />));
  return value as T;
}

function setFlags(roles: FeatureFlagGate, scope: FeatureFlagGate) {
  flags.roles = roles;
  flags['roles-customer-scope'] = scope;
}

const everyCustomer = { ...everythingBut(), customers: { all: true, items: [] } };

beforeEach(() => {
  person.me = limitedTo('own-1');
  setFlags('on', 'on');
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('useCustomerLimit', () => {
  it('limited: both flags on and /me without every customer', () => {
    expect(read(useCustomerLimit)).toBe('limited');
  });

  it.each<[FeatureFlagGate, FeatureFlagGate]>([
    ['on', 'off'],
    ['off', 'on'],
    ['off', 'off'],
  ])('nobody is limited with roles %s and roles-customer-scope %s', (roles, scope) => {
    setFlags(roles, scope);
    expect(read(useCustomerLimit)).toBe('every');
    expect(read(useOwnCustomerIds)).toBeNull();
  });

  it('a person with every customer, or one an older backend sends no customers for, never waits for the flags', () => {
    setFlags('loading', 'loading');
    person.me = everyCustomer;
    expect(read(useCustomerLimit)).toBe('every');
    person.me = everythingBut();
    expect(read(useCustomerLimit)).toBe('every');
  });

  it('waits for what may still limit them: the flags, then /me', () => {
    setFlags('loading', 'loading');
    expect(read(useCustomerLimit)).toBe('loading');
    setFlags('on', 'on');
    person.me = null;
    expect(read(useCustomerLimit)).toBe('loading');
  });
});

describe('useOwnCustomerIds', () => {
  it('gives the raw ids of the global ones /me lists, and none for a person with no customer', () => {
    person.me = limitedTo('own-1', 'own-2');
    expect(read(useOwnCustomerIds)).toEqual(new Set(['own-1', 'own-2']));
    person.me = limitedTo();
    expect(read(useOwnCustomerIds)).toEqual(new Set());
  });

  it('lists them as soon as /me answers, while the flags are still awaited', () => {
    setFlags('loading', 'loading');
    expect(read(useOwnCustomerIds)).toEqual(new Set(['own-1']));
    person.me = null;
    expect(read(useOwnCustomerIds)).toBeNull();
  });
});

describe('useEveryCustomerRequirement', () => {
  it('is unmet for a limited person whose role allows it, with the customers as the reason', () => {
    expect(read(() => useEveryCustomerRequirement('SETTINGS_MANAGE'))).toEqual({
      met: false,
      reason: EVERY_CUSTOMER_REASON,
    });
  });

  it("says the role's reason first: more customers would not open it", () => {
    person.me = { ...limitedTo('own-1'), permissions: everythingBut('SETTINGS_MANAGE').permissions };
    expect(read(() => useEveryCustomerRequirement('SETTINGS_MANAGE'))).toEqual({
      met: false,
      reason: needsPermissionReason('SETTINGS_MANAGE'),
    });
  });

  it('is the plain requirement for everyone else', () => {
    person.me = everyCustomer;
    expect(read(() => useEveryCustomerRequirement('SETTINGS_MANAGE')).met).toBe(true);
    person.me = limitedTo('own-1');
    setFlags('on', 'off');
    expect(read(() => useEveryCustomerRequirement('SETTINGS_MANAGE')).met).toBe(true);
  });
});
