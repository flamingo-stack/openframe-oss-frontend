/**
 * Making and deleting a role on the Roles page (CU-17tkuw6b73y): what a new role is copied from and sends, when each
 * action is closed and why, and what a refusal leaves on screen.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';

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
  usePathname: () => '/settings/roles',
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

import {
  button,
  changeRole,
  customRole,
  dialog,
  field,
  levelOn,
  openedRole,
  openPage,
  press,
  refusal,
  resetServer,
  roleCard,
  sent,
  server,
  signIn,
  type,
  unsaved,
} from './roles-page.fixtures';

const text = () => document.body.textContent ?? '';
const toasts = () => toast.mock.calls.map(([{ title }]) => title);

beforeEach(() => {
  vi.clearAllMocks();
  resetServer(person);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

const created = () => sent('newRoleFormMutation')[0]?.input;
/** The role a new one starts from, as the dialog offers them; the picked one marked. */
const sources = () =>
  Array.from(dialog()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [], radio => [
    radio.value,
    radio.getAttribute('aria-checked') === 'true',
  ]);
const pickSource = async (id: string) => {
  const radio = dialog()?.querySelector<HTMLButtonElement>(`[role="radio"][value="${id}"]`);
  if (!radio) throw new Error(`no source "${id}"`);
  await press(radio);
};
const CREATE = 'Create and edit levels';

/** 50 custom roles: no room for another. */
const fillWithRoles = () => {
  server.roles = [...server.roles, ...Array.from({ length: 49 }, (_, i) => customRole(`r-${i}`, `Role ${i}`))];
};
/** What the page says about the limit; undefined when it says nothing. */
const limitNotice = () => document.querySelector('[role="status"]:has(p)')?.textContent ?? undefined;

describe('a new role', () => {
  it('starts from Technician, among the roles the person may give', async () => {
    await openPage();
    await press('New role');
    expect(document.activeElement).toBe(field('Name *'));
    expect(sources()).toEqual([
      ['ADMIN', false],
      ['TECHNICIAN', true],
      ['r-night', false],
      ['NOTHING', false],
    ]);
    expect(button(CREATE).disabled).toBe(true);
  });

  it('is sent with the copied levels, without the hidden area, and opens to be edited', async () => {
    await openPage();
    await press('New role');
    await type('Name *', ' Weekend crew ');
    await pickSource('r-night');
    expect(dialog()?.textContent).toContain('changing Night shift later does not change this role');
    await press(CREATE);
    expect(created()).toEqual({
      name: 'Weekend crew',
      description: null,
      // The copied role's own: only a built-in role can be a template.
      template: 'TECHNICIAN',
      levels: [
        { area: 'DEVICES', level: 'MANAGE' },
        { area: 'REMOTE_SESSIONS', level: 'MANAGE' },
        { area: 'UNATTENDED_ACCESS', level: 'NONE' },
        { area: 'MONITORING', level: 'VIEW' },
        { area: 'BILLING', level: 'NONE' },
      ],
    });
    expect(dialog()).toBeNull();
    expect(toasts()).toEqual(['Weekend crew created']);
    expect([openedRole(), levelOn('Devices'), unsaved()]).toEqual(['Weekend crew', 'Manage', null]);
    expect(roleCard('Weekend crew')).toBeDefined();
  });

  it('from nothing has no levels and no template', async () => {
    await openPage();
    await press('New role');
    await type('Name *', 'Auditor');
    await type('Description', 'Reads');
    await pickSource('NOTHING');
    await press(CREATE);
    expect(created()).toEqual({ name: 'Auditor', description: 'Reads', template: null, levels: [] });
  });

  it('with a name another role has is not sent; one taken meanwhile is said under the field', async () => {
    await openPage();
    await press('New role');
    await type('Name *', 'night SHIFT');
    await press(CREATE);
    expect(dialog()?.textContent).toContain('Another role has this name');
    expect(toast.mock.lastCall).toEqual([
      { title: 'Cannot create yet', description: 'Another role has this name', variant: 'destructive' },
    ]);
    expect(created()).toBeUndefined();

    toast.mockClear();
    await type('Name *', 'Weekend crew');
    server.refuse = refusal('ROLE_NAME_TAKEN');
    await press(CREATE);
    expect(toasts()).toEqual(['Role not created']);
    expect(dialog()?.textContent).toContain('Another role has this name');
    expect(field('Name *').value).toBe('Weekend crew');
  });

  it('opens empty again after it was closed', async () => {
    await openPage();
    await press('New role');
    await type('Name *', 'Weekend');
    await press('Cancel');
    expect(dialog()).toBeNull();
    await press('New role');
    expect(field('Name *').value).toBe('');
  });

  it('is closed at 50 custom roles, and so is a copy', async () => {
    fillWithRoles();
    await openPage();
    expect([button('New role').disabled, button('Duplicate').disabled]).toEqual([true, true]);
    expect(limitNotice()).toBe(
      '50 of 50 custom roles' + 'A tenant can have up to 50 custom roles. Delete one that nobody holds to add another.',
    );

    await press(roleCard('Role 0'));
    await press('Delete');
    await press('Delete role');
    expect(limitNotice()).toBeUndefined();
    expect(button('New role').disabled).toBe(false);
  });

  it('at the limit says so only to who could make a role', async () => {
    signIn(person, 'READ_ONLY', 'USERS_AND_ROLES_MANAGE');
    fillWithRoles();
    await openPage();
    expect(limitNotice()).toBeUndefined();
  });
});

describe('Duplicate', () => {
  it('opens the same dialog with that role picked and a free name', async () => {
    server.roles = [...server.roles, customRole('r-copy', 'Night shift copy')];
    await openPage('r-night');
    await press('Duplicate');
    expect(field('Name *').value).toBe('Night shift copy 2');
    expect(field('Description').value).toBe('On call at night');
    expect(sources().find(([, picked]) => picked)?.[0]).toBe('r-night');
  });

  it('is not offered for Owner', async () => {
    await openPage('OWNER');
    expect(() => button('Duplicate')).toThrow();
    expect(() => button('Delete')).toThrow();
  });
});

describe('Delete', () => {
  it('asks, deletes, and opens the first role that can be edited', async () => {
    await openPage('r-night');
    await press('Delete');
    expect(dialog()?.textContent).toContain('Delete "Night shift"?');
    await press('Delete role');
    expect(sent('deleteRoleDialogMutation')).toEqual([{ input: { id: 'r-night' } }]);
    expect(toasts()).toEqual(['Night shift deleted']);
    expect(() => roleCard('Night shift')).toThrow();
    expect([openedRole(), window.location.search]).toEqual(['Technician', '']);
  });

  it('is closed while anyone holds the role; a built-in one has none', async () => {
    changeRole('r-night', { holders: { users: 1, invitations: 1, apiKeys: 0 } });
    await openPage('r-night');
    expect(button('Delete').disabled).toBe(true);
    expect(text()).toContain('1 person and 1 open invitation have this role');
    await press(roleCard('Technician'));
    expect(() => button('Delete')).toThrow();
  });

  it('of a role someone was given meanwhile: refused, and the page says who holds it', async () => {
    await openPage('r-night');
    await press('Delete');
    changeRole('r-night', { holders: { users: 1, invitations: 0, apiKeys: 0 } });
    server.refuse = refusal('ROLE_IN_USE');
    await press('Delete role');
    expect(dialog()).toBeNull();
    expect(toasts()).toEqual(['Night shift not deleted']);
    expect(text()).toContain('1 person has this role');
    expect(button('Delete').disabled).toBe(true);
  });
});
