import type { AccessLevel } from '@/generated/schema-enums';
import type { EditorSection, RolesData } from '../hooks/use-roles';
import type { RoleRecord } from './role-record';

const LOADING_SECTIONS: EditorSection[] = [
  {
    group: 'DEVICES_AND_REMOTE',
    areas: ['DEVICES', 'REMOTE_SESSIONS', 'UNATTENDED_ACCESS', 'SOFTWARE', 'INCIDENTS'],
  },
  { group: 'AUTOMATION', areas: ['SCRIPT_LIBRARY', 'SCRIPT_RUNS', 'MONITORING'] },
  { group: 'SERVICE_DESK', areas: ['TICKETS', 'TIME_ENTRIES', 'KNOWLEDGE_BASE'] },
  {
    group: 'COMPANY',
    areas: ['CUSTOMERS', 'CLOUD_TENANTS', 'USERS_AND_ROLES', 'API_KEYS', 'SETTINGS', 'AUDIT_LOG', 'BILLING'],
  },
  { group: 'MINGO', areas: ['MINGO'] },
];

/** The areas without all three levels. */
const LOADING_LEVELS: Partial<Record<string, readonly AccessLevel[]>> = {
  UNATTENDED_ACCESS: ['NONE', 'MANAGE'],
  AUDIT_LOG: ['NONE', 'VIEW'],
};

/** A role of the loading form: every read part is drawn as a bar. */
const loadingRole = (id: string): RoleRecord => ({
  id,
  name: '',
  description: '',
  builtIn: true,
  locked: false,
  template: null,
  levels: {},
  version: null,
  holders: { users: 0, invitations: 0, apiKeys: 0 },
});

/**
 * What the page draws, inert, while the roles and the catalogue are read: the four built-in roles, which every tenant
 * has, and the catalogue as this build knows it.
 */
export const LOADING_DATA: RolesData = {
  roles: ['OWNER', 'ADMIN', 'TECHNICIAN', 'READ_ONLY'].map(loadingRole),
  sections: LOADING_SECTIONS,
  hiddenAreas: [],
  rules: {
    dependencies: [],
    levelsOf: area => LOADING_LEVELS[area] ?? ['NONE', 'VIEW', 'MANAGE'],
  },
  grantable: null,
};
