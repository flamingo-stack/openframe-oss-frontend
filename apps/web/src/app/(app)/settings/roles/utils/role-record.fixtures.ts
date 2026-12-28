import type { RoleRecord } from './role-record';

/** Technician as the backend sends it, on a few areas: a role to change in a test. */
export const roleRecord = (over: Partial<RoleRecord> = {}): RoleRecord => ({
  id: 'TECHNICIAN',
  name: 'Technician',
  description: 'Works on devices and tickets',
  builtIn: true,
  locked: false,
  template: null,
  levels: { DEVICES: 'MANAGE', TICKETS: 'MANAGE', AUDIT_LOG: 'NONE', BILLING: 'NONE' },
  version: null,
  holders: { users: 0, invitations: 0, apiKeys: 0 },
  ...over,
});

/** A custom role made from Technician. */
export const customRecord = (over: Partial<RoleRecord> = {}): RoleRecord =>
  roleRecord({
    id: 'r-night',
    name: 'Night shift',
    description: 'On call at night',
    builtIn: false,
    template: 'TECHNICIAN',
    levels: { DEVICES: 'VIEW', TICKETS: 'MANAGE', AUDIT_LOG: 'VIEW', BILLING: 'NONE' },
    version: 3,
    ...over,
  });
