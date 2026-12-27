/** What the signed-in person may do to a role, and the reason they read when they may not (CU-17tkuw6b73y). */

import { describe, expect, it } from 'vitest';
import {
  createProblem,
  CUSTOM_ROLES_MAX,
  deleteProblem,
  duplicateProblem,
  type Editor,
  editorOf,
  editProblem,
  ownLevels,
} from './role-access';
import { customRecord, roleRecord } from './role-record.fixtures';

const night = customRecord();
const technician = roleRecord();
const admin = roleRecord({ id: 'ADMIN', name: 'Admin', locked: true });

const editor = (over: Partial<Editor> = {}): Editor => ({
  canManage: true,
  ownRoleId: 'ADMIN',
  ownLevels: { DEVICES: 'MANAGE', TICKETS: 'MANAGE', AUDIT_LOG: 'MANAGE', BILLING: 'MANAGE' },
  grantable: new Set(['ADMIN', 'TECHNICIAN', 'r-night']),
  ...over,
});

describe('the person’s own levels', () => {
  it('are what /me permits, by area', () => {
    const held = new Set(['DEVICES_VIEW', 'DEVICES_MANAGE', 'TICKETS_VIEW']);
    expect(ownLevels(['DEVICES', 'TICKETS', 'BILLING'], held)).toEqual({
      DEVICES: 'MANAGE',
      TICKETS: 'VIEW',
      BILLING: 'NONE',
    });
  });

  it('are none until /me is read', () => {
    const rest = { canManage: false, ownRoleId: null, grantable: null };
    expect(editorOf(['DEVICES'], 'loading', rest).ownLevels).toEqual({ DEVICES: 'NONE' });
  });
});

describe('editing a role', () => {
  it('is open to someone who manages roles and may give this one', () => {
    expect(editProblem(night, editor())).toBeUndefined();
    expect(editProblem(technician, editor())).toBeUndefined();
  });

  it('is closed for Owner and Admin, whoever asks', () => {
    expect(editProblem(admin, editor())).toBe('Admin always has every level, so it cannot be edited');
  });

  it('needs Manage on Users and roles', () => {
    expect(editProblem(night, editor({ canManage: false, grantable: null }))).toBe(
      'You can see roles but not change them: that needs Manage on Users and roles',
    );
  });

  it('is closed on the role the person holds', () => {
    expect(editProblem(night, editor({ ownRoleId: 'r-night' }))).toBe(
      'This is your own role: someone above you edits it',
    );
  });

  it('is closed on a role above their own, naming the areas, one the editor does not draw included', () => {
    const lower = editor({
      ownRoleId: 'r-lead',
      ownLevels: { DEVICES: 'VIEW', TICKETS: 'VIEW' },
      grantable: new Set(['r-lead']),
    });
    expect(editProblem(night, lower)).toBe('This role allows more than your own on Tickets and Audit log');
    // Refused by the backend for a reason the levels do not show: no area is named.
    expect(editProblem(night, editor({ grantable: new Set() }))).toBe('This role allows more than your own');
  });
});

describe('the actions', () => {
  const customRoles = (count: number) => Array.from({ length: count }, (_, i) => customRecord({ id: `r-${i}` }));

  it('a new role needs Manage and room for one more', () => {
    expect(createProblem([technician, night], editor())).toBeUndefined();
    expect(createProblem([night], editor({ canManage: false }))).toContain('Manage on Users and roles');
    expect(createProblem([technician, ...customRoles(CUSTOM_ROLES_MAX - 1)], editor())).toBeUndefined();
    expect(createProblem([technician, ...customRoles(CUSTOM_ROLES_MAX)], editor())).toBe(
      'A tenant can have up to 50 custom roles. Delete one that nobody holds to add another.',
    );
  });

  it('Duplicate also needs a role the person may give; their own is one', () => {
    expect(duplicateProblem(night, [night], editor({ ownRoleId: 'r-night' }))).toBeUndefined();
    expect(duplicateProblem(night, customRoles(CUSTOM_ROLES_MAX), editor())).toContain('50 custom roles');
    expect(duplicateProblem(night, [night], editor({ grantable: new Set() }))).toContain('more than your own');
  });

  it('Delete also needs nobody to hold it', () => {
    expect(deleteProblem(night, editor())).toBeUndefined();
    const held = customRecord({ holders: { users: 1, invitations: 1, apiKeys: 0 } });
    expect(deleteProblem(held, editor())).toBe('Held by 1 person and 1 open invitation. Change their role first.');
    expect(deleteProblem(held, editor({ canManage: false }))).toContain('Manage on Users and roles');
  });
});
