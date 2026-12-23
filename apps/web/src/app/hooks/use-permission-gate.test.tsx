// The RBAC gates (CU-17tkuw6b73x): read `/me` `permissions` from the session query, today's UI while roles are off,
// "loading" until both `/me` and the flag have answered.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useBillingAccessGate } from './use-billing-access-gate';
import {
  useAccessAnswered,
  useAdminRoleGate,
  useCustomerScopeGate,
  useFeatureWithView,
  useHeldPermissions,
  usePermissionGate,
  usePermissionLookup,
  usePermissionOrAdminGate,
  usePermissionRequirement,
  useRemoteToolsAccess,
  useRolesGate,
} from './use-permission-gate';

const state = vi.hoisted(() => ({
  isReady: true,
  me: null as MeResponse | null,
  flags: {} as Record<string, FeatureFlagGate>,
}));

vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  useAuthSession: () => ({
    isReady: state.isReady,
    isAuthenticated: !!state.me?.authenticated,
    me: state.me,
    user: state.me?.user ?? null,
  }),
  backendRunsRoles: (answer: MeResponse | null) => answer?.features?.roles === true,
}));
vi.mock('./use-feature-flag', () => ({ useFeatureFlagGate: (name: string) => state.flags[name] ?? 'off' }));

function me(access: Partial<MeResponse> & { roles?: string[] }): MeResponse {
  const { roles = ['ADMIN'], ...rest } = access;
  return { authenticated: true, user: { id: 'u1', roles }, ...rest };
}

let container: HTMLDivElement;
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

beforeEach(() => {
  state.isReady = true;
  state.me = null;
  state.flags = { roles: 'on', 'roles-customer-scope': 'on' };
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useRolesGate', () => {
  it('is loading until /me answers', () => {
    state.isReady = false;
    expect(read(useRolesGate)).toBe('loading');
  });

  it('is off where the backend does not run roles, whatever the flag (a backend from before RBAC sends no features)', () => {
    state.me = me({});
    expect(read(useRolesGate)).toBe('off');
    state.me = me({ features: { roles: false } });
    expect(read(useRolesGate)).toBe('off');
  });

  it('follows the flag where the backend runs roles', () => {
    state.me = me({ features: { roles: true } });
    expect(read(useRolesGate)).toBe('on');
    state.flags.roles = 'loading';
    expect(read(useRolesGate)).toBe('loading');
    state.flags.roles = 'off';
    expect(read(useRolesGate)).toBe('off');
  });
});

describe('useCustomerScopeGate', () => {
  it('needs roles on as well as its own flag', () => {
    state.me = me({ features: { roles: true } });
    expect(read(useCustomerScopeGate)).toBe('on');
    state.flags['roles-customer-scope'] = 'off';
    expect(read(useCustomerScopeGate)).toBe('off');
    state.flags = { roles: 'off', 'roles-customer-scope': 'on' };
    expect(read(useCustomerScopeGate)).toBe('off');
  });
});

describe('usePermissionGate', () => {
  it('allows everything with roles off: today’s UI', () => {
    state.me = me({ permissions: [], features: { roles: false } });
    expect(read(() => usePermissionGate('DEVICES_MANAGE'))).toBe('allowed');
  });

  it('reads the permissions with roles on, never the role or the legacy roles', () => {
    state.me = me({
      roles: ['OWNER'],
      role: { id: 'OWNER', name: 'Owner', builtIn: true },
      levels: [{ area: 'DEVICES', level: 'MANAGE' }],
      permissions: ['DEVICES_VIEW'],
      features: { roles: true },
    });
    expect(read(() => usePermissionGate('DEVICES_VIEW'))).toBe('allowed');
    expect(read(() => usePermissionGate('DEVICES_MANAGE'))).toBe('denied');
  });

  it('denies everything to a person whose permissions are missing (a role that no longer exists)', () => {
    state.me = me({ role: null, permissions: null, features: { roles: true } });
    expect(read(() => usePermissionGate('DEVICES_VIEW'))).toBe('denied');
  });

  it('is loading while the flag is unanswered', () => {
    state.me = me({ permissions: [], features: { roles: true } });
    state.flags.roles = 'loading';
    expect(read(() => usePermissionGate('DEVICES_VIEW'))).toBe('loading');
  });

  it('does not wait for the flag for a permission /me lists: it is allowed whichever way the flag goes', () => {
    state.me = me({ permissions: ['DEVICES_VIEW'], features: { roles: true } });
    state.flags.roles = 'loading';
    expect(read(() => usePermissionGate('DEVICES_VIEW'))).toBe('allowed');
  });
});

describe('useAccessAnswered', () => {
  it('says whether /me has answered, whatever the flag', () => {
    state.isReady = false;
    expect(read(useAccessAnswered)).toBe(false);
    state.isReady = true;
    state.me = me({ permissions: [], features: { roles: true } });
    state.flags.roles = 'loading';
    expect(read(useAccessAnswered)).toBe(true);
  });
});

describe('useHeldPermissions', () => {
  it('is loading until /me answers', () => {
    state.isReady = false;
    expect(read(useHeldPermissions)).toBe('loading');
  });

  it('is everything with roles off', () => {
    state.me = me({ features: { roles: true }, permissions: [] });
    state.flags = { roles: 'off' };
    expect(read(useHeldPermissions)).toBe('all');
  });

  it('is what /me lists with roles on', () => {
    state.me = me({ features: { roles: true }, permissions: ['DEVICES_VIEW', 'TICKETS_MANAGE'] });
    expect(read(useHeldPermissions)).toEqual(new Set(['DEVICES_VIEW', 'TICKETS_MANAGE']));
    state.me = me({ features: { roles: true } });
    expect(read(useHeldPermissions)).toEqual(new Set());
  });
});

describe('usePermissionRequirement', () => {
  it('is unmet only on a definite no, with the reason naming the area', () => {
    state.me = me({ permissions: ['DEVICES_VIEW'], features: { roles: true } });
    expect(read(() => usePermissionRequirement('DEVICES_MANAGE'))).toEqual({
      met: false,
      reason: 'Needs Manage on Devices',
    });
    state.flags.roles = 'loading';
    expect(read(() => usePermissionRequirement('DEVICES_MANAGE')).met).toBe(true);
  });
});

describe('useBillingAccessGate', () => {
  it('follows Billing View with roles on, for any role', () => {
    state.me = me({ roles: ['ADMIN'], permissions: ['DEVICES_MANAGE'], features: { roles: true } });
    expect(read(useBillingAccessGate)).toBe('denied');
    state.me = me({ roles: ['TECHNICIAN'], permissions: ['BILLING_VIEW'], features: { roles: true } });
    expect(read(useBillingAccessGate)).toBe('allowed');
  });

  it('keeps today’s owners-and-admins rule with roles off', () => {
    state.me = me({ roles: ['ADMIN'], features: { roles: false } });
    expect(read(useBillingAccessGate)).toBe('allowed');
    state.me = me({ roles: ['TECHNICIAN'], features: { roles: false } });
    expect(read(useBillingAccessGate)).toBe('denied');
  });
});

/** A `/me` of a role, with roles on: the built-in ones by their id, a custom one by its own. */
const withRole = (id: string, permissions: string[] = []) =>
  me({ role: { id, name: id, builtIn: id !== 'custom-1' }, permissions, features: { roles: true } });

describe('useAdminRoleGate (the places the backend still keeps to the Owner and Admins)', () => {
  it('allows the Owner and Admins, whatever their permissions', () => {
    state.me = withRole('OWNER');
    expect(read(useAdminRoleGate)).toBe('allowed');
    state.me = withRole('ADMIN');
    expect(read(useAdminRoleGate)).toBe('allowed');
  });

  it('denies every other role, a custom one holding every permission included, and no role at all', () => {
    state.me = withRole('TECHNICIAN', ['MONITORING_MANAGE', 'REMOTE_SESSIONS_MANAGE']);
    expect(read(useAdminRoleGate)).toBe('denied');
    state.me = withRole('custom-1', ['MONITORING_MANAGE', 'REMOTE_SESSIONS_MANAGE', 'TIME_ENTRIES_MANAGE']);
    expect(read(useAdminRoleGate)).toBe('denied');
    state.me = me({ role: null, features: { roles: true } });
    expect(read(useAdminRoleGate)).toBe('denied');
  });

  it('allows with roles off, as today, and is loading until /me and the flag answer', () => {
    state.me = me({ roles: ['TECHNICIAN'], features: { roles: false } });
    expect(read(useAdminRoleGate)).toBe('allowed');
    state.me = withRole('TECHNICIAN');
    state.flags.roles = 'loading';
    expect(read(useAdminRoleGate)).toBe('loading');
    // Allowed whichever way the flag goes, so the Owner and Admins do not wait for it.
    state.me = withRole('ADMIN');
    expect(read(useAdminRoleGate)).toBe('allowed');
    state.isReady = false;
    state.me = null;
    expect(read(useAdminRoleGate)).toBe('loading');
  });
});

describe('useRemoteToolsAccess (MeshCentral)', () => {
  it('opens to the Owner or an Admin with Remote sessions Manage', () => {
    state.me = withRole('ADMIN', ['REMOTE_SESSIONS_MANAGE']);
    expect(read(useRemoteToolsAccess)).toBe('open');
    state.me = withRole('OWNER', ['REMOTE_SESSIONS_MANAGE']);
    expect(read(useRemoteToolsAccess)).toBe('open');
  });

  it('names the role first, then the permission', () => {
    state.me = withRole('TECHNICIAN', ['REMOTE_SESSIONS_MANAGE']);
    expect(read(useRemoteToolsAccess)).toBe('role');
    state.me = withRole('custom-1', []);
    expect(read(useRemoteToolsAccess)).toBe('role');
    state.me = withRole('ADMIN', ['REMOTE_SESSIONS_VIEW']);
    expect(read(useRemoteToolsAccess)).toBe('permission');
  });

  it('opens with roles off and waits while the answer is pending', () => {
    state.me = me({ roles: ['TECHNICIAN'], features: { roles: false } });
    expect(read(useRemoteToolsAccess)).toBe('open');
    state.flags.roles = 'loading';
    for (const waiting of [withRole('TECHNICIAN', ['REMOTE_SESSIONS_MANAGE']), withRole('ADMIN', [])]) {
      state.me = waiting;
      expect(read(useRemoteToolsAccess)).toBe('loading');
    }
    state.me = withRole('ADMIN', ['REMOTE_SESSIONS_MANAGE']);
    expect(read(useRemoteToolsAccess)).toBe('open');
  });
});

describe('usePermissionOrAdminGate (what only the Owner and Admins were offered before roles)', () => {
  it('follows the permission with roles on, for any role', () => {
    state.me = withRole('TECHNICIAN', ['INCIDENTS_MANAGE']);
    expect(read(() => usePermissionOrAdminGate('INCIDENTS_MANAGE'))).toBe('allowed');
    state.me = withRole('ADMIN', ['INCIDENTS_VIEW']);
    expect(read(() => usePermissionOrAdminGate('INCIDENTS_MANAGE'))).toBe('denied');
  });

  it('keeps the owners-and-admins rule with roles off', () => {
    state.me = me({ roles: ['OWNER'], features: { roles: false } });
    expect(read(() => usePermissionOrAdminGate('INCIDENTS_MANAGE'))).toBe('allowed');
    state.me = me({ roles: ['TECHNICIAN'], features: { roles: false } });
    expect(read(() => usePermissionOrAdminGate('INCIDENTS_MANAGE'))).toBe('denied');
  });

  it('is loading until the flag answers', () => {
    state.me = withRole('ADMIN', ['INCIDENTS_MANAGE']);
    state.flags.roles = 'loading';
    expect(read(() => usePermissionOrAdminGate('INCIDENTS_MANAGE'))).toBe('loading');
  });
});

describe('usePermissionLookup', () => {
  it('answers each permission as its own gate does', () => {
    const both = () => {
      const access = read(usePermissionLookup);
      return [access('TICKETS_VIEW'), access('DEVICES_VIEW')];
    };
    expect(both()).toEqual(['loading', 'loading']);
    state.me = me({ permissions: ['TICKETS_VIEW'], features: { roles: true } });
    expect(both()).toEqual(['allowed', 'denied']);
    state.flags.roles = 'loading';
    expect(both()).toEqual(['allowed', 'loading']);
    state.flags.roles = 'off';
    expect(both()).toEqual(['allowed', 'allowed']);
  });
});

describe("useFeatureWithView: a module's gate for a person", () => {
  const withView = (feature: FeatureFlagGate) => read(() => useFeatureWithView(feature, 'TICKETS_VIEW'));

  it("is the module's own answer for a person with the View", () => {
    state.me = me({ permissions: ['TICKETS_VIEW'], features: { roles: true } });
    expect((['on', 'off', 'loading'] as const).map(withView)).toEqual(['on', 'off', 'loading']);
  });

  it('is off for a person without it, while the module is still read too', () => {
    state.me = me({ permissions: [], features: { roles: true } });
    expect((['on', 'off', 'loading'] as const).map(withView)).toEqual(['off', 'off', 'off']);
  });

  it('is loading while the View is read, except where the module is off anyway', () => {
    expect((['on', 'off', 'loading'] as const).map(withView)).toEqual(['loading', 'off', 'loading']);
  });

  it("is the module's own answer with roles off", () => {
    state.flags.roles = 'off';
    state.me = me({ permissions: [], features: { roles: true } });
    expect((['on', 'off', 'loading'] as const).map(withView)).toEqual(['on', 'off', 'loading']);
  });
});
