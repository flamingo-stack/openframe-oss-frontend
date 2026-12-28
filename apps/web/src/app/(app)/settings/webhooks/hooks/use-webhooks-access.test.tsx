/** Who may see and change webhooks: the permissions the API checks with roles on, owners and admins with roles off. */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { useWebhooksAccess, type WebhooksAccess } from './use-webhooks-access';

const session = vi.hoisted(() => ({ me: null as MeResponse | null, visiting: false }));

vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  useAuthSession: () => ({
    isReady: true,
    isAuthenticated: session.me !== null,
    me: session.me,
    user: session.me?.user ?? null,
  }),
  backendRunsRoles: (answer: MeResponse | null) => answer?.features?.roles === true,
}));
/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => 'on' }));
vi.mock('@/app/(auth)/auth/stores', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ user: { isSuperUser: session.visiting } }),
}));

function signIn(role: string, permissions: string[], roles = true) {
  session.me = { authenticated: true, user: { id: 'u1', roles: [role] }, permissions, features: { roles } };
}

function read(): Omit<WebhooksAccess, 'requires'> {
  const { view, manage } = access();
  return { view, manage };
}

function access(): WebhooksAccess {
  let seen: WebhooksAccess | undefined;
  function Probe() {
    seen = useWebhooksAccess();
    return null;
  }
  mount(<Probe />);
  if (!seen) throw new Error('not rendered');
  return seen;
}

beforeEach(() => {
  session.me = null;
  session.visiting = false;
  customers.limit = 'every';
});
afterEach(unmountAll);

it('waits for the session', () => {
  expect(read()).toEqual({ view: 'loading', manage: false });
});

it.each([
  ['Manage on Settings changes them', ['SETTINGS_VIEW', 'SETTINGS_MANAGE'], 'allowed', true],
  ['View on Settings only looks', ['SETTINGS_VIEW'], 'allowed', false],
  ['API keys alone opens nothing', ['API_KEYS_MANAGE'], 'denied', false],
])('roles on: %s, whatever the role is called', (_name, permissions, view, manage) => {
  signIn('CUSTOM', permissions);
  expect(read()).toEqual({ view, manage });
});

it.each([
  ['ADMIN', 'allowed', true],
  ['TECHNICIAN', 'denied', false],
])('roles off: %s is %s', (role, view, manage) => {
  signIn(role, [], false);
  expect(read()).toEqual({ view, manage });
});

it('a visiting super user may only look', () => {
  signIn('OWNER', ['SETTINGS_VIEW', 'SETTINGS_MANAGE']);
  session.visiting = true;
  expect(read()).toEqual({ view: 'allowed', manage: false });
});

it.each([true, false])(
  'roles %s: a person limited to some customers sees the actions and why they are closed',
  roles => {
    signIn('ADMIN', ['SETTINGS_VIEW', 'SETTINGS_MANAGE'], roles);
    expect(access()).toMatchObject({ view: 'allowed', manage: true, requires: { met: true } });
    customers.limit = 'limited';
    expect(access()).toEqual({
      view: 'allowed',
      manage: true,
      requires: { met: false, reason: 'Needs access to every customer' },
    });
  },
);
