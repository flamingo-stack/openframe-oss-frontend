import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isAccessRefusal,
  nameRefusedPermissions,
  needsPermissionReason,
  onAccessRefused,
  parsePermission,
  permissionDeniedMessage,
  permissionLabel,
  retryUnlessRefused,
} from './access';

describe('permissionLabel', () => {
  it('names a permission in the UI words: the level on the area', () => {
    expect(permissionLabel('DEVICES_MANAGE')).toBe('Manage on Devices');
    expect(permissionLabel('USERS_AND_ROLES_VIEW')).toBe('View on Users and roles');
    expect(permissionLabel('UNATTENDED_ACCESS_MANAGE')).toBe('Manage on Unattended access');
    expect(permissionLabel('OWNERSHIP_TRANSFER')).toBe('Ownership transfer');
  });

  it('shows a permission this build does not know as the backend sent it, never nothing', () => {
    expect(permissionLabel('FLEET_PROXY_MANAGE')).toBe('fleet proxy manage');
    expect(parsePermission('FLEET_PROXY_MANAGE')).toBeNull();
  });
});

describe('needsPermissionReason', () => {
  it('is the tooltip of an action the person may not run', () => {
    expect(needsPermissionReason('DEVICES_MANAGE')).toBe('Needs Manage on Devices');
  });
});

describe('nameRefusedPermissions', () => {
  const unsubscribes: Array<() => void> = [];
  afterEach(() => {
    for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
  });

  function listen() {
    const listener = vi.fn();
    unsubscribes.push(onAccessRefused(listener));
    return listener;
  }

  it('replaces the message of a FORBIDDEN that names its permission and reports the refusal', () => {
    const listener = listen();
    const errors = [
      { message: 'Access denied', extensions: { code: 'FORBIDDEN', permission: 'DEVICES_MANAGE' } },
      { message: 'Not found', extensions: { code: 'NOT_FOUND' } },
    ];
    nameRefusedPermissions(errors);
    expect(errors[0].message).toBe(permissionDeniedMessage('DEVICES_MANAGE'));
    expect(errors[0].message).toContain('Manage on Devices');
    expect(errors[1].message).toBe('Not found');
    expect(listener).toHaveBeenCalledExactlyOnceWith('DEVICES_MANAGE');
  });

  it('keeps the message of a refusal that names no permission, and still reports it', () => {
    const listener = listen();
    const errors = [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }];
    nameRefusedPermissions(errors);
    expect(errors[0].message).toBe('Access denied');
    expect(listener).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('a refused grant: its reason in our words, reported for `/me` to be asked again', () => {
    const listener = listen();
    const errors = [
      { message: 'Grant refused', extensions: { code: 'GRANT_NOT_ALLOWED', reason: 'CUSTOMERS_OUTSIDE_YOURS' } },
    ];
    nameRefusedPermissions(errors);
    expect(errors[0].message).toBe('You can give only the customers you have yourself');
    expect(listener).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('a change of the role the person holds reads as the Roles page says it', () => {
    const errors = [
      {
        message: 'You cannot change or delete your own role',
        extensions: { code: 'GRANT_NOT_ALLOWED', reason: 'OWN_ROLE' },
      },
    ];
    nameRefusedPermissions(errors);
    expect(errors[0].message).toBe('This is your own role: someone above you edits it');
  });

  it('keeps what the backend said of a grant refused for a reason this build does not know, or for none', () => {
    const listener = listen();
    const errors = [
      { message: 'Not on a Sunday', extensions: { code: 'GRANT_NOT_ALLOWED', reason: 'SUNDAY' } },
      { message: 'This role no longer exists', extensions: { code: 'ROLE_NOT_FOUND' } },
    ];
    nameRefusedPermissions(errors);
    expect(errors.map(({ message }) => message)).toEqual(['Not on a Sunday', 'This role no longer exists']);
    expect(listener).toHaveBeenCalledOnce();
  });

  it('reports nothing for errors that are no refusal', () => {
    const listener = listen();
    nameRefusedPermissions([{ message: 'Boom', extensions: { code: 'INTERNAL_ERROR' } }, null]);
    nameRefusedPermissions(undefined);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('isAccessRefusal', () => {
  it('is an error that carries the code FORBIDDEN, from a raw-POST read or from Relay', () => {
    expect(isAccessRefusal(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }))).toBe(true);
    const relay = Object.assign(new Error('No data returned'), {
      source: { errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] },
    });
    expect(isAccessRefusal(relay)).toBe(true);
  });

  it('is not any other failure, whatever its message says', () => {
    expect(isAccessRefusal(new Error('FORBIDDEN'))).toBe(false);
    expect(isAccessRefusal(Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }))).toBe(false);
    expect(isAccessRefusal({ code: 'FORBIDDEN' })).toBe(false);
    expect(isAccessRefusal(undefined)).toBe(false);
  });
});

describe('retryUnlessRefused', () => {
  it('asks again up to the limit, and never after a refusal', () => {
    const retry = retryUnlessRefused(2);
    const failure = new Error('Request failed with status 500');
    expect([0, 1, 2].map(failures => retry(failures, failure))).toEqual([true, true, false]);
    expect(retry(0, Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }))).toBe(false);
  });
});
