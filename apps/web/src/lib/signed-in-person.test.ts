import { describe, expect, it } from 'vitest';
import { isOwnNameRead, signedInName, signedInRoles } from './signed-in-person';

const ME = { id: 'u-1', email: 'ann@acme.test' };

describe('signedInName', () => {
  it.each([
    ['the names read win over /me', { firstName: 'Ann', lastName: 'Lee', displayName: 'Old Name' }, 'Ann Lee'],
    ['one name read is the name', { firstName: 'Ann', displayName: 'Old Name' }, 'Ann'],
    ['names cleared are not brought back by /me', { firstName: '', lastName: '', displayName: 'Old Name' }, ''],
    ['names not read: the one of /me', { displayName: 'Ann Lee' }, 'Ann Lee'],
    ['a null name is not read', { firstName: null, lastName: null, displayName: 'Ann Lee' }, 'Ann Lee'],
    ["the email's local part is no name", { displayName: 'ann' }, ''],
    ['the id is no name', { displayName: 'u-1' }, ''],
    ['nothing known', {}, ''],
  ])('%s', (_case, person, name) => {
    expect(signedInName({ ...ME, ...person })).toBe(name);
  });

  it('is empty while nobody is known', () => {
    expect(signedInName(null)).toBe('');
  });
});

describe('isOwnNameRead', () => {
  it('is what tells an empty name from one not read', () => {
    expect(isOwnNameRead({ ...ME, lastName: '' })).toBe(true);
    expect(isOwnNameRead({ ...ME, displayName: 'Ann Lee' })).toBe(false);
    expect(isOwnNameRead(null)).toBe(false);
  });
});

describe('signedInRoles', () => {
  it('names the role held where the backend runs roles, else the legacy ones', () => {
    expect(signedInRoles({ ...ME, roles: ['ADMIN'], roleName: 'Service desk' })).toEqual(['Service desk']);
    expect(signedInRoles({ ...ME, roles: ['OWNER', 'ADMIN'], roleName: null })).toEqual(['OWNER', 'ADMIN']);
    expect(signedInRoles(null)).toEqual([]);
  });
});
