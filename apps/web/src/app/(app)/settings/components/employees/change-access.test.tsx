/**
 * People's access on the Employees page (CU-17tkuw6b73z), over the real gates, readers and dialogs: what each row says,
 * what may be done to a person and why not, what a change of role and customers sends, and what a refusal leaves on
 * screen. Only the server is answered here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { onAccessRefused } from '@/lib/access';
import { formatDate } from '@/lib/format-date';
import { toGlobalId } from '@/lib/relay-id';

const toast = vi.hoisted(() => vi.fn());
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () => {
  const { sessionOf } = await import('@/app/hooks/permission-gate.fixtures');
  return sessionOf(person);
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/employees',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/api-client', () => ({
  REQUEST_TIMEOUT_MS: 30_000,
  apiClient: { post: async () => (await import('./employees-access.fixtures')).searchCustomers() },
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

import {
  ADMIN,
  alertText,
  button,
  choose,
  customers,
  customersRadio,
  dialog,
  dialogText,
  NIGHT_SHIFT,
  openMenu,
  openPage,
  openSelect,
  pick,
  pickCustomers,
  press,
  refusal,
  resetServer,
  row,
  select,
  sent,
  server,
  signIn,
  TECHNICIAN,
  togglePicks,
  userNode,
} from './employees-access.fixtures';

const CHANGE = 'Change role and customers';
const globalId = (id: string) => toGlobalId('Organization', id);

/** The backend takes the change, and answers with the person as they are after it. */
const accept = (over: object) => {
  server.mutations.changeAccessModalMutation = () => {
    server.people = server.people.map((user, index) => (index === 0 ? { ...user, ...over } : user));
    return { data: { setUserAccess: { user: server.people[0] } } };
  };
};
const change = () => sent('changeAccessModalMutation')[0]?.input;

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  resetServer(person);
  server.people = [userNode('u-1', 'Maya')];
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('what a row says', () => {
  it('the role and the customers by name, and when the person joined', async () => {
    server.people = [
      userNode('u-1', 'Maya'),
      userNode('u-2', 'Jerome', { role: NIGHT_SHIFT, customers: customers(['org-raw-globex', 'org-raw-acme']) }),
      userNode('u-3', 'Petra', { customers: customers(['org-raw-initech']) }),
      userNode('u-4', 'Sam', { customers: customers([]) }),
    ];
    await openPage();
    expect(row('Maya').textContent).toContain('TechnicianEvery customer');
    expect(row('Maya').textContent).toContain(`Joined ${formatDate('2026-03-14T09:00:00Z')}`);
    expect(row('Jerome').textContent).toContain('Night shift2 customers');
    expect(row('Jerome').textContent).toContain('Acme, Globex');
    expect(row('Petra').textContent).toContain('TechnicianInitech');
    expect(row('Sam').textContent).toContain('No customers');
  });

  it('access the person may not see is hidden, a role that is gone is no role', async () => {
    server.people = [
      userNode('u-1', 'Maya', { role: null, customers: null }),
      userNode('u-2', 'Jerome', { role: null, customers: customers('all') }),
    ];
    await openPage();
    expect(row('Maya').textContent).toMatch(/Hidden.*Hidden/);
    expect(row('Jerome').textContent).toContain('No roleEvery customer');
  });
});

describe('what may be done to a person', () => {
  it('both actions, as the backend allows them', async () => {
    await openPage();
    expect(await openMenu('Maya')).toEqual([
      [CHANGE, false],
      ['Delete', false],
    ]);
  });

  it('refused by the backend: both are drawn closed with the reason', async () => {
    server.people = [userNode('u-1', 'Maya', { canEdit: false, canRemove: false, reason: 'ABOVE_YOUR_ACCESS' })];
    await openPage();
    const reason = 'This person has more access than you';
    expect(await openMenu('Maya')).toEqual([
      [`${CHANGE}${reason}`, true],
      [`Delete${reason}`, true],
    ]);
  });

  it('their own row: no Delete, and their own access is not theirs to change', async () => {
    server.people = [userNode('me', 'Maya', { canEdit: false, canRemove: true, reason: 'SELF' })];
    await openPage();
    expect(await openMenu('Maya')).toEqual([[`${CHANGE}You cannot change your own access`, true]]);
  });

  it('a deletion stays on the list, which reads its page again', async () => {
    server.mutations.confirmDeleteUserModalMutation = () => {
      server.people = [];
      return {
        data: { deleteUser: { user: { __typename: 'User', id: toGlobalId('User', 'u-1'), status: 'DELETED' } } },
      };
    };
    await openPage();
    await choose('Maya', 'Delete');
    await press('Delete User');
    expect(sent('usersListTableQuery')).toHaveLength(2);
    expect(() => row('Maya')).toThrow();
  });
});

describe('changing the role and customers', () => {
  it('starts from what the person has: nothing to save until it changes', async () => {
    server.people = [userNode('u-1', 'Maya', { customers: customers(['org-raw-acme', 'org-raw-globex']) })];
    await openPage();
    await choose('Maya', CHANGE);
    expect(dialogText()).toContain('Maya Chen · maya@acme.test');
    expect(select('Role')?.textContent).toBe('Technician');
    expect(dialogText()).toContain('Works on devices and tickets');
    expect(customersRadio('Selected customers')?.getAttribute('aria-checked')).toBe('true');
    expect(dialogText()).toContain('Acme');
    expect(button('Save').disabled).toBe(true);

    // Taken off and put back is no change.
    await togglePicks('Globex');
    expect(button('Save').disabled).toBe(false);
    await togglePicks('Globex');
    expect(button('Save').disabled).toBe(true);
  });

  it('sends the role and the customers by their global ids, and the row shows what the backend saved', async () => {
    accept({ role: NIGHT_SHIFT, customers: customers(['org-raw-acme', 'org-raw-initech']) });
    await openPage();
    await choose('Maya', CHANGE);
    expect(await openSelect('Role')).toEqual(['Admin', 'Technician', 'Read-only', 'Night shift']);
    await pick('Role', 'Night shift');
    await pickCustomers('Selected customers');
    await togglePicks('Acme', 'Initech');
    await press('Save');

    expect(change()).toEqual({
      userId: toGlobalId('User', 'u-1'),
      roleId: NIGHT_SHIFT.id,
      customers: { all: false, ids: [globalId('org-raw-acme'), globalId('org-raw-initech')] },
    });
    expect(dialog()).toBeUndefined();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Access changed', description: 'Maya Chen: Night shift · 2 customers' }),
    );
    expect(row('Maya').textContent).toContain('Night shift2 customers');
    expect(sent('usersListTableQuery')).toHaveLength(2);
  });

  it('every customer is sent as no customers at all, for Admin always', async () => {
    server.people = [userNode('u-1', 'Maya', { customers: customers(['org-raw-acme']) })];
    accept({ role: ADMIN, customers: customers('all') });
    await openPage();
    await choose('Maya', CHANGE);
    await pick('Role', 'Admin');
    expect(customersRadio('Every customer')).toBeUndefined();
    expect(dialogText()).toContain('Everything. This role always has every customer.');
    await press('Save');
    expect(change()).toEqual({ userId: toGlobalId('User', 'u-1'), roleId: 'ADMIN' });
  });

  it('no customers may be given, and the form says what that means', async () => {
    await openPage();
    await choose('Maya', CHANGE);
    await pickCustomers('Selected customers');
    expect(dialogText()).toContain('see no customer data until someone adds customers');
    accept({ customers: customers([]) });
    await press('Save');
    expect(change()?.customers).toEqual({ all: false, ids: [] });
  });

  it('says what happens to open sessions and API keys', async () => {
    await openPage();
    await choose('Maya', CHANGE);
    expect(dialogText()).toContain('Their open sessions end, so they may have to sign in again.');
    expect(dialogText()).toContain('Giving the access back does not enable them.');
  });

  it('refused: the reason in our words, the pick kept and marked by what may be given now', async () => {
    const accessRefused = vi.fn();
    const unsubscribe = onAccessRefused(accessRefused);
    await openPage();
    await choose('Maya', CHANGE);
    await pick('Role', 'Night shift');
    server.mutations.changeAccessModalMutation = () => refusal('GRANT_NOT_ALLOWED', { reason: 'ROLE_ABOVE_YOURS' });
    server.grantable = { roles: [TECHNICIAN], customers: 'all' };
    server.asked = [];
    await press('Save');
    unsubscribe();

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Access not changed', description: 'This role allows more than your own' }),
    );
    // `/me`, what may be given and the list are all read again.
    expect(accessRefused).toHaveBeenCalledOnce();
    expect(sent('useGrantableAccessQuery')).toHaveLength(1);
    expect(sent('usersListTableQuery')).toHaveLength(1);
    expect(select('Role')?.textContent).toBe('Night shift');
    expect(alertText()).toBe('You cannot give the role Night shift: pick another');
    expect(button('Save').disabled).toBe(true);
  });

  it('what may be given cannot be read: said so, Save closed, and Retry reads it', async () => {
    server.grantable = null;
    await openPage();
    await choose('Maya', CHANGE);
    expect(alertText()).toContain("Couldn't load the roles you can give.");
    expect(button('Save').disabled).toBe(true);
    server.grantable = { roles: [TECHNICIAN, NIGHT_SHIFT], customers: 'all' };
    await press('Retry');
    await pick('Role', 'Night shift');
    expect(button('Save').disabled).toBe(false);
  });

  it('a person limited to some customers gives only their own, and never an Admin', async () => {
    server.people = [userNode('u-1', 'Maya', { customers: customers(['org-raw-acme']) })];
    server.grantable = { roles: [ADMIN, TECHNICIAN], customers: ['org-raw-acme', 'org-raw-globex'] };
    accept({ customers: customers(['org-raw-acme', 'org-raw-globex']) });
    await openPage();
    await choose('Maya', CHANGE);
    expect(await openSelect('Role')).toEqual(['Technician']);
    expect(customersRadio('Every customer')).toBeUndefined();
    await togglePicks('Globex');
    await press('Save');
    expect(change()?.customers).toEqual({ all: false, ids: [globalId('org-raw-acme'), globalId('org-raw-globex')] });
  });
});

describe('with the customer scope off', () => {
  beforeEach(() => answerFeatureFlags({ roles: true, 'roles-customer-scope': false, 'data-table-grid': true }));

  it('only the role is changed, and no customers are sent', async () => {
    accept({ role: NIGHT_SHIFT });
    await openPage();
    await choose('Maya', 'Change role');
    expect(customersRadio('Every customer')).toBeUndefined();
    await pick('Role', 'Night shift');
    await press('Save');
    expect(change()).toEqual({ userId: toGlobalId('User', 'u-1'), roleId: NIGHT_SHIFT.id });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Maya Chen: Night shift' }));
  });

  it('a person limited to some customers would get every one: the form says so', async () => {
    server.people = [userNode('u-1', 'Maya', { customers: customers(['org-raw-acme']) })];
    await openPage();
    await choose('Maya', 'Change role');
    expect(dialogText()).toContain('saving gives every customer');
    expect(button('Save').disabled).toBe(true);
  });
});

it('roles off: the page of before, with no word of roles by name, customers or a row menu', async () => {
  answerFeatureFlags({ 'data-table-grid': true });
  signIn();
  server.people = [userNode('u-1', 'Maya', { roles: ['ADMIN'] })];
  await openPage();
  expect(row('Maya').textContent).toContain('ADMIN');
  expect(row('Maya').textContent).not.toContain('Every customer');
  expect(row('Maya').querySelector('button[aria-label="More actions"]')).toBeNull();
  expect(sent('defaultAccessCardQuery')).toEqual([]);
  expect(sent('useGrantableAccessQuery')).toEqual([]);
});
