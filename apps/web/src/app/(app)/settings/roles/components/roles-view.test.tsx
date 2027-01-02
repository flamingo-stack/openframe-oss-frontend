/**
 * The Roles page (CU-17tkuw6b73y): the list, the editor and saving, over the real gates and readers. What is changed
 * moves what hangs on it, Save sends the whole role, and unsaved edits survive someone else's save, a refusal and
 * leaving the page.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';

const toast = vi.hoisted(() => vi.fn());
const person = vi.hoisted((): TestPerson => ({ me: null }));
const column = vi.hoisted(() => ({ narrow: false }));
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
  useContentMdUp: () => !column.narrow,
}));

import {
  button,
  changeRole,
  customRole,
  field,
  goTo,
  lastSave,
  leaveByBreadcrumb,
  levelOn,
  openedRole,
  openLevels,
  openPage,
  openRoleList,
  pickLevel,
  press,
  refusal,
  resetServer,
  roleCard,
  saveElsewhere,
  sent,
  server,
  settle,
  trail,
  type,
  unsaved,
} from './roles-page.fixtures';

const text = () => document.body.textContent ?? '';
const toasts = () => toast.mock.calls.map(([{ title }]) => title);
const levelSent = (area: string) =>
  lastSave()?.levels.find((sentLevel: { area: string }) => sentLevel.area === area)?.level;

beforeEach(() => {
  vi.clearAllMocks();
  column.narrow = false;
  resetServer(person);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the list and the role beside it', () => {
  it('names each role’s kind and holders, and opens the first one that can be edited', async () => {
    await openPage();
    expect(roleCard('Technician').textContent).toBe('TechnicianBuilt in · 2 people · 1 open invitation · 1 API key');
    expect(roleCard('Night shift').textContent).toBe('Night shiftCustom');
    expect(openedRole()).toBe('Technician');
    expect(roleCard('Technician').getAttribute('aria-current')).toBe('true');
  });

  it('opens the role of the address; for one that is not there, the first again', async () => {
    await openPage('r-night');
    expect(openedRole()).toBe('Night shift');
    await act(async () => goTo('?role=r-gone'));
    expect(openedRole()).toBe('Technician');
  });

  it('puts the picked role in the address: Back returns to the list once, not through every role', async () => {
    await openPage();
    const pushed = vi.spyOn(window.history, 'pushState');
    await press(roleCard('Night shift'));
    expect(window.location.search).toBe('?role=r-night');
    await press(roleCard('Admin'));
    expect(window.location.search).toBe('?role=ADMIN');
    expect(pushed).toHaveBeenCalledTimes(1);
  });

  it('brings the opened role into the list’s own view, wherever it was opened from', async () => {
    // The list shows 300 px, each of the cards is 100 px high, and nothing else has a size.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.matches('nav[aria-label="Roles"] > ul')) return new DOMRect(0, 50, 240, 300);
      const item = this.closest('nav[aria-label="Roles"] li');
      const list = item?.parentElement;
      if (!item || !list) return new DOMRect();
      return new DOMRect(0, 50 + Array.from(list.children).indexOf(item) * 100 - list.scrollTop, 240, 100);
    });
    server.roles = [...server.roles, ...Array.from({ length: 6 }, (_, i) => customRole(`r-${i}`, `Role ${i}`))];
    const names = server.roles.map(({ name }) => name);
    const scrolled = () => document.querySelector('nav[aria-label="Roles"] > ul')?.scrollTop;
    const bottomOf = (name: string) => (names.indexOf(name) + 1) * 100;

    await openPage('r-5');
    expect(scrolled()).toBe(bottomOf('Role 5') - 300);
    // In sight already: the list stays where it is.
    await press(roleCard('Role 4'));
    expect(scrolled()).toBe(bottomOf('Role 5') - 300);
    await act(async () => goTo(`?role=${server.roles[0].id}`));
    expect(scrolled()).toBe(0);
  });

  it('draws the catalogue’s sections, without the area it hides', async () => {
    const page = await openPage('r-night');
    const areas = Array.from(page.querySelectorAll('[role="group"][aria-label]'), g => g.getAttribute('aria-label'));
    expect(areas).toEqual(['Devices', 'Remote sessions', 'Unattended access', 'Monitoring', 'Billing']);
    expect(levelOn('Monitoring')).toBe('View');
    expect(text()).toContain('See policy results and saved queries');
  });

  it('draws the Audit log once the catalogue shows it, with the levels it has there', async () => {
    server.showsAuditLog = true;
    await openPage('r-night');
    expect([levelOn('Audit log'), openLevels('Audit log')]).toEqual(['View', ['None', 'View']]);
    expect(text()).toContain('Read the audit log, access events included, for customers in scope');
    await pickLevel('Audit log', 'None');
    expect(unsaved()).toEqual(['Audit log: View → None']);
  });

  it('marks where a custom role is not its template’s now', async () => {
    await openPage('r-night');
    // Unattended access and Monitoring.
    expect(text().match(/Differs from the Technician template/g)).toHaveLength(2);
    await pickLevel('Monitoring', 'Manage');
    expect(text().match(/Differs from the Technician template/g)).toHaveLength(1);
  });
});

describe('changing levels', () => {
  it('raises what the new level needs, step by step, and says so', async () => {
    changeRole('r-night', { levels: server.roles[3].levels.map(({ area }) => ({ area, level: 'NONE' as const })) });
    await openPage('r-night');
    await pickLevel('Unattended access', 'Manage');
    expect([levelOn('Remote sessions'), levelOn('Devices')]).toEqual(['Manage', 'View']);
    expect(toast).toHaveBeenCalledWith({
      title: '2 more levels changed',
      description: 'Remote sessions set to Manage, Devices set to View.',
      variant: 'info',
    });
    expect(unsaved()).toEqual([
      'Devices: None → View',
      'Remote sessions: None → Manage',
      'Unattended access: None → Manage',
    ]);
  });

  it('lowers what needed the old level, to the highest that is still allowed', async () => {
    await openPage();
    await pickLevel('Devices', 'None');
    expect([levelOn('Remote sessions'), levelOn('Unattended access'), levelOn('Monitoring')]).toEqual([
      'None',
      'None',
      'View',
    ]);
    expect(toasts()).toEqual(['3 more levels changed']);
  });

  it('says whom it reaches, and that keys can be disabled for good; changed back, nothing is left', async () => {
    await openPage();
    await pickLevel('Billing', 'View');
    expect(text()).toContain('2 people, 1 open invitation and 1 API key have this role.');
    expect(text()).toContain('disabled and cannot be enabled again');
    expect(roleCard('Technician').textContent).toContain('Unsaved');
    await pickLevel('Billing', 'None');
    expect(unsaved()).toBeNull();
    expect(roleCard('Technician').textContent).not.toContain('Unsaved');
  });
});

describe('saving', () => {
  it('sends the whole role, the hidden area as it was, and shows what was saved', async () => {
    await openPage('r-night');
    await pickLevel('Billing', 'View');
    await type('Name', ' Weekend ');
    await type('Description', '');
    await press('Save role');
    expect(lastSave()).toEqual({
      id: 'r-night',
      version: 3,
      name: 'Weekend',
      description: '',
      levels: [
        { area: 'DEVICES', level: 'MANAGE' },
        { area: 'REMOTE_SESSIONS', level: 'MANAGE' },
        { area: 'UNATTENDED_ACCESS', level: 'NONE' },
        { area: 'MONITORING', level: 'VIEW' },
        { area: 'AUDIT_LOG', level: 'VIEW' },
        { area: 'BILLING', level: 'VIEW' },
      ],
    });
    expect(toasts()).toEqual(['Weekend saved']);
    expect(unsaved()).toBeNull();
    expect([openedRole(), levelOn('Billing')]).toEqual(['Weekend', 'View']);
    // The next save goes on from the new version.
    await pickLevel('Billing', 'None');
    await press('Save role');
    expect(lastSave()?.version).toBe(4);
  });

  it('a built-in role: its levels only, there are no fields', async () => {
    await openPage();
    expect(() => field('Name')).toThrow();
    await pickLevel('Billing', 'View');
    await press('Save role');
    expect(lastSave()).toMatchObject({ id: 'TECHNICIAN', name: null, description: null, version: null });
  });

  it('waits for a name that may be saved', async () => {
    await openPage('r-night');
    await type('Name', ' ');
    expect(text()).toContain('Name the role');
    expect(button('Save role').disabled).toBe(true);
    await type('Name', 'technician');
    expect(text()).toContain('Another role has this name');
    await type('Name', 'Night shift 2');
    expect(button('Save role').disabled).toBe(false);
  });

  it('a name someone took meanwhile is said under the field', async () => {
    await openPage('r-night');
    await type('Name', 'Weekend');
    server.refuse = refusal('ROLE_NAME_TAKEN');
    await press('Save role');
    expect(toasts()).toEqual(['Night shift not saved']);
    expect(text()).toContain('Another role has this name');
    expect(button('Save role').disabled).toBe(true);
  });

  it.each([
    ['GRANT_NOT_ALLOWED', { reason: 'ROLE_ABOVE_YOURS' }, 'This role allows more than your own'],
    ['GRANT_NOT_ALLOWED', { reason: 'OWN_ROLE' }, 'This is your own role: someone above you edits it'],
    ['LEVEL_DEPENDENCY', {}, 'LEVEL_DEPENDENCY from the backend'],
  ])('a refusal (%s) keeps the edits, says why and reads the roles again', async (code, extensions, words) => {
    await openPage();
    await pickLevel('Billing', 'View');
    server.refuse = refusal(code, extensions);
    const reads = sent('useRolesQuery').length;
    await press('Save role');
    expect(toast).toHaveBeenLastCalledWith({
      title: 'Technician not saved',
      description: words,
      variant: 'destructive',
    });
    expect(unsaved()).toEqual(['Billing: None → View']);
    expect(sent('useRolesQuery')).toHaveLength(reads + 1);
  });
});

describe('two people on one role', () => {
  it('the second is told, sees both changes, and saves them on the new version', async () => {
    await openPage('r-night');
    await pickLevel('Billing', 'View');
    saveElsewhere('r-night', 'MONITORING', 'NONE');
    await press('Save role');
    expect(toast.mock.lastCall?.[0].description).toContain('Your changes are kept');
    expect(text()).toContain('Someone else changed this role');
    expect([levelOn('Monitoring'), levelOn('Billing')]).toEqual(['None', 'View']);
    expect(unsaved()).toEqual(['Billing: None → View']);

    await press('Save role');
    expect(toasts().at(-1)).toBe('Night shift saved');
    expect([lastSave()?.version, levelSent('MONITORING'), levelSent('BILLING')]).toEqual([4, 'NONE', 'VIEW']);
    expect(text()).not.toContain('Someone else changed this role');
  });

  it('a dependency the two changes break together is marked, and Save waits until it is solved', async () => {
    await openPage('r-night');
    await pickLevel('Monitoring', 'Manage');
    saveElsewhere('r-night', 'REMOTE_SESSIONS', 'NONE');
    saveElsewhere('r-night', 'DEVICES', 'NONE');
    await press('Save role');
    expect(text()).toContain('Monitoring at Manage needs Devices at View');
    expect(button('Save role').disabled).toBe(true);
    await pickLevel('Devices', 'View');
    expect(text()).not.toContain('Monitoring at Manage needs Devices at View');
    expect(button('Save role').disabled).toBe(false);
  });

  it('a role deleted under the edits takes them with it', async () => {
    await openPage('r-night');
    await pickLevel('Billing', 'View');
    server.roles = server.roles.filter(({ id }) => id !== 'r-night');
    await press('Save role');
    expect(toasts()).toContain('Night shift was deleted');
    expect([openedRole(), unsaved()]).toEqual(['Technician', null]);
  });
});

describe('leaving unsaved changes', () => {
  const startEditing = async () => {
    await openPage('r-night');
    await pickLevel('Billing', 'View');
  };

  it('for another role asks first: Cancel stays, Discard goes there', async () => {
    await startEditing();
    await press(roleCard('Technician'));
    expect(text()).toContain('Discard changes to Night shift?');
    await press('Cancel');
    expect([openedRole(), unsaved()]).toEqual(['Night shift', ['Billing: None → View']]);
    await press(roleCard('Technician'));
    await press('Discard');
    expect([openedRole(), unsaved()]).toEqual(['Technician', null]);
    await press(roleCard('Night shift'));
    expect(levelOn('Billing')).toBe('None');
  });

  it('for the list of a narrow page asks nothing: they are kept, and the list marks the role', async () => {
    column.narrow = true;
    await startEditing();
    expect(trail()).toEqual(['Roles', 'Night shift']);
    await openRoleList();
    expect(trail()).toEqual(['Roles']);
    expect(text()).not.toContain('Discard changes');
    expect(window.location.search).toBe('');
    expect(roleCard('Night shift').textContent).toContain('Unsaved');
    await press(roleCard('Night shift'));
    expect([window.location.search, unsaved()]).toEqual(['?role=r-night', ['Billing: None → View']]);
    await openRoleList();
    await press(roleCard('Technician'));
    expect(text()).toContain('Discard changes to Night shift?');
  });

  it('by a breadcrumb asks first: Cancel stays with the changes, Discard lets it go', async () => {
    await openPage('r-night');
    expect((await leaveByBreadcrumb()).answer).toBe(true);
    await pickLevel('Billing', 'View');
    const stays = (await leaveByBreadcrumb()).answer;
    expect(text()).toContain('Discard changes to Night shift?');
    await press('Cancel');
    await expect(stays).resolves.toBe(false);
    expect(unsaved()).toEqual(['Billing: None → View']);
    const goes = (await leaveByBreadcrumb()).answer;
    await press('Discard');
    await expect(goes).resolves.toBe(true);
    expect(unsaved()).toBeNull();
  });

  it('for a new role asks too; without changes nothing is asked', async () => {
    await startEditing();
    await press('New role');
    expect(text()).toContain('Discard changes to Night shift?');
    await press('Discard');
    expect(field('Name *')).toBeDefined();
  });

  it('for another page keeps them, says so, and shows them on the way back', async () => {
    await startEditing();
    unmountAll();
    await settle();
    expect(toasts()).toEqual(['Changes to Night shift are not saved']);
    goTo('/settings/roles');
    await openPage();
    expect([openedRole(), unsaved()]).toEqual(['Night shift', ['Billing: None → View']]);
    await press('Discard');
    unmountAll();
    await settle();
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('while they are being saved asks nothing: the page goes on once they are, or says that they are not', async () => {
    const answer = Promise.withResolvers<void>();
    server.holdUntil = answer.promise;
    await startEditing();
    await press('Save role');
    await press(roleCard('Technician'));
    expect(text()).not.toContain('Discard changes');
    expect(openedRole()).toBe('Night shift');
    answer.resolve();
    await settle();
    expect(toasts()).toEqual(['Night shift saved']);
    expect([openedRole(), unsaved()]).toEqual(['Technician', null]);

    const refused = Promise.withResolvers<void>();
    server.holdUntil = refused.promise;
    server.refuse = refusal('GRANT_NOT_ALLOWED');
    await pickLevel('Billing', 'View');
    await press('Save role');
    unmountAll();
    await settle();
    expect(toast).toHaveBeenCalledTimes(1);
    refused.resolve();
    await settle();
    expect(toasts().at(-1)).toBe('Technician not saved');
    await openPage();
    expect(unsaved()).toEqual(['Billing: None → View']);
  });

  it('a sign-out drops them', async () => {
    await startEditing();
    unmountAll();
    act(() => useAuthStore.setState({ user: null }));
    await openPage('r-night');
    expect(unsaved()).toBeNull();
  });

  it('a reload is asked about by the browser, on any page, only while there are changes', async () => {
    const reload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await startEditing();
    expect(reload()).toBe(true);
    unmountAll();
    await settle();
    // On another page of the app they are kept, and a reload drops them all the same.
    expect(reload()).toBe(true);
    await openPage('r-night');
    await press('Discard');
    expect(reload()).toBe(false);

    await pickLevel('Billing', 'View');
    await pickLevel('Billing', 'None');
    expect(reload()).toBe(false);
    await pickLevel('Billing', 'View');
    act(() => useAuthStore.setState({ user: null }));
    expect(reload()).toBe(false);
  });
});
