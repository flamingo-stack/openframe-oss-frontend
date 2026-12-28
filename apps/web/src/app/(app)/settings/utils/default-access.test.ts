import { expect, it } from 'vitest';
import type { GrantableAccess, GrantableRole } from '../hooks/use-grantable-access';
import { ACCESS_PRESETS, mayGive, newPeopleAccess, presetAccess } from './default-access';

const role = (id: string): GrantableRole => ({ id, name: id, description: null, locked: id === 'ADMIN' });
const access = (roles: string[], everyCustomer: boolean): GrantableAccess => ({
  roles: roles.map(role),
  everyCustomer,
  customers: everyCustomer ? [] : [{ value: 'org-acme', label: 'Acme' }],
});
const given = (own: GrantableAccess) =>
  ACCESS_PRESETS.map(presetAccess).flatMap(preset => (preset && mayGive(preset, own) ? [preset.words] : []));

it('a preset may be given by a person who has its role to give and its customers', () => {
  expect(given(access(['ADMIN', 'TECHNICIAN', 'READ_ONLY'], true))).toEqual([
    'Admin, every customer',
    'Technician, every customer',
    'Technician, no customers',
    'Read-only, every customer',
  ]);
  expect(given(access(['READ_ONLY'], true))).toEqual(['Read-only, every customer']);
  expect(given(access(['TECHNICIAN', 'READ_ONLY'], false))).toEqual(['Technician, no customers']);
});

it('new people get the saved preset, and Admin until it applies', () => {
  const preset = 'READ_ONLY_ALL_CUSTOMERS';
  expect(newPeopleAccess({ preset, applies: true })?.words).toBe('Read-only, every customer');
  expect(newPeopleAccess({ preset, applies: false })?.words).toBe('Admin, every customer');
});

it('a preset newer than this build has no words', () => {
  expect(presetAccess('SOMETHING_NEW')).toBeUndefined();
  expect(newPeopleAccess({ preset: 'SOMETHING_NEW', applies: true })).toBeUndefined();
});
