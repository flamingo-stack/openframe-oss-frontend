/**
 * Who may do what on the Roles page (CU-17tkuw6b73y): without Manage it is read and nothing else, nobody edits the role
 * they hold or one above their own, and with roles off (or not answered yet) the backend is asked nothing.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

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
  dialog,
  field,
  levelOn,
  openedRole,
  openLevels,
  openPage,
  pickLevel,
  press,
  resetServer,
  roleCard,
  sent,
  server,
  settle,
  signIn,
} from './roles-page.fixtures';

const text = () => document.body.textContent ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  resetServer(person);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

const AREAS = ['Devices', 'Remote sessions', 'Unattended access', 'Monitoring', 'Billing'];

describe('without Manage on Users and roles', () => {
  beforeEach(() => signIn(person, 'READ_ONLY', 'USERS_AND_ROLES_MANAGE'));

  it('every role is read, its levels too; nothing can be changed, with the reason', async () => {
    await openPage('r-night');
    expect([openedRole(), levelOn('Devices')]).toEqual(['Night shift', 'Manage']);
    expect(text()).toContain('On call at night');
    expect(text()).toContain('You can see roles but not change them: that needs Manage on Users and roles');
    expect(AREAS.flatMap(openLevels)).toEqual([]);
    expect(['New role', 'Duplicate', 'Delete'].map(label => button(label).disabled)).toEqual([true, true, true]);
    expect(() => field('Name')).toThrow();
  });

  it('what the person may give is not asked: the backend would refuse the whole read', async () => {
    await openPage();
    expect(sent('useRolesQuery')).toEqual([{ list: true, manage: false }]);
  });
});

describe('with Manage', () => {
  it('Owner and Admin are locked; Admin can be copied', async () => {
    await openPage('ADMIN');
    expect(text()).toContain('Admin always has every level, so it cannot be edited');
    expect(AREAS.flatMap(openLevels)).toEqual([]);
    expect(button('Duplicate').disabled).toBe(false);
  });

  it('the role one holds is read-only, and can be copied', async () => {
    signIn(person, 'r-night');
    await openPage('r-night');
    expect(text()).toContain('This is your own role: someone above you edits it');
    expect(AREAS.flatMap(openLevels)).toEqual([]);
    expect(button('Duplicate').disabled).toBe(false);
  });

  it('a role above one’s own is read-only, with the areas, a hidden one too', async () => {
    signIn(person, 'r-lead', 'UNATTENDED_ACCESS_MANAGE', 'AUDIT_LOG_VIEW', 'AUDIT_LOG_MANAGE');
    server.grantable = [];
    await openPage();
    expect(text()).toContain('This role allows more than your own on Unattended access');
    expect(button('Duplicate').disabled).toBe(true);
    await press(roleCard('Night shift'));
    expect(text()).toContain('This role allows more than your own on Audit log');
    expect(button('Delete').disabled).toBe(true);
  });

  it('a level above one’s own cannot be picked, and the row says so', async () => {
    signIn(person, 'r-lead', 'BILLING_MANAGE');
    await openPage();
    expect([openLevels('Billing'), openLevels('Devices')]).toEqual([
      ['None', 'View'],
      ['None', 'View', 'Manage'],
    ]);
    expect(text().match(/Your own level here is View: you cannot give more/g)).toHaveLength(1);
  });

  it('losing Manage while editing keeps the edits and closes Save', async () => {
    await openPage();
    await pickLevel('Billing', 'View');
    signIn(person, 'READ_ONLY', 'USERS_AND_ROLES_MANAGE');
    changeRole('TECHNICIAN', { version: 1 });
    unmountAll();
    await openPage();
    expect(text()).toContain('Billing: None → View');
    expect(button('Save role').disabled).toBe(true);
  });
});

describe('the roles flag', () => {
  it('off: a 404, nothing asked for', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    answerFeatureFlags({ roles: false });
    const page = await openPage();
    expect(page.textContent).toBe('NOT_FOUND');
    expect(server.asked).toEqual([]);
    vi.restoreAllMocks();
  });

  it('not answered: the page is drawn, inert, and nothing is asked for until it is', async () => {
    useFeatureFlagsStore.getState().reset();
    const page = await openPage();
    expect(page.textContent).toContain('Unattended access');
    expect(button('New role').disabled).toBe(true);
    // Nothing is said about what the person may do before it is known.
    expect(page.textContent).not.toContain('Manage on Users and roles');
    expect(server.asked).toEqual([]);
    act(() => answerFeatureFlags({ roles: true }));
    await settle();
    expect(openedRole()).toBe('Technician');
  });

  it('guards every operation on roles: they are all sent from this folder', () => {
    const folder = join(import.meta.dirname, '..');
    const generated = join(import.meta.dirname, '../../../../../__generated__');
    const operations = readdirSync(generated)
      .filter(file =>
        /"text": "(?:query|mutation)[^\n]*\b(?:accessCatalogue|createRole|updateRole|deleteRole)\b/.test(
          readFileSync(join(generated, file), 'utf8'),
        ),
      )
      .map(file => file.replace('.graphql.ts', ''));
    const here = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter(file => /(?<!test)\.tsx?$/.test(file))
      .map(file => readFileSync(join(folder, file), 'utf8'))
      .join('\n');
    expect(operations).toHaveLength(4);
    expect(operations.filter(name => !new RegExp(`(?:query|mutation) ${name}\\b`).test(here))).toEqual([]);
  });
});

describe('a failed read', () => {
  it('says so, and Try Again reads', async () => {
    server.readFails = true;
    const page = await openPage();
    expect(page.textContent).toContain("Couldn't load the roles.");
    expect(button('New role').disabled).toBe(true);
    server.readFails = false;
    await press('Try Again');
    expect(openedRole()).toBe('Technician');
    expect(dialog()).toBeNull();
  });
});
