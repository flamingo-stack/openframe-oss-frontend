import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  nameRefusedPermissions,
  needsPermissionReason,
  onAccessRefused,
  parsePermission,
  permissionDeniedMessage,
  permissionLabel,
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

  it('reports nothing for errors that are no refusal', () => {
    const listener = listen();
    nameRefusedPermissions([{ message: 'Boom', extensions: { code: 'INTERNAL_ERROR' } }, null]);
    nameRefusedPermissions(undefined);
    expect(listener).not.toHaveBeenCalled();
  });
});
