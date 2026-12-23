/**
 * Changing a check needs Manage on Monitoring (RBAC, CU-17tkuw6b73x): with roles on, the edit controls are drawn for
 * everyone and disabled with the reason without it; with roles off only the Owner and Admins see them. Until `/me`
 * says which, they are drawn disabled with no reason: a control is live only on a definite yes.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useCheckEditAccess } from '../hooks/use-check-edit-access';
import type { Check, CheckOverride } from '../utils/check-transform';
import { CheckPageContent } from './check-page-content';
import { ChecksList } from './checks-list';

const gates = vi.hoisted(() => ({
  roles: 'on' as 'loading' | 'on' | 'off',
  admin: 'allowed' as 'loading' | 'allowed' | 'denied',
  met: true,
}));

vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => gates.roles,
  usePermissionOrAdminGate: () => gates.admin,
  usePermissionRequirement: (permission: string) => ({ met: gates.met, reason: `Needs ${permission}` }),
}));

const NODE = {
  id: 'c1',
  check: 'resource-battery',
  title: 'Battery is worn out',
  platform: 'MACOS',
  description: 'The battery holds too little charge.',
  severity: 'LOW',
  type: 'IT',
  intervalSeconds: 3600,
  enabled: true,
  enabledScopeType: 'DEFAULT',
  overrideCount: 1,
  parameters: [
    {
      parameter: 'minHealthPercent',
      label: 'Battery health',
      unit: 'PERCENT',
      firesWhen: 'BELOW',
      value: 80,
      defaultValue: 80,
      min: 1,
      max: 100,
      scopeType: 'DEFAULT',
    },
  ],
};

// No Relay transform in vitest: a `graphql` tag is an object, the list's read answers the one check, and
// `readInlineData` hands the ref back.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useLazyLoadQuery: () => ({ insightChecks: [NODE] }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/monitoring/checks',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../hooks/use-check-mutations', () => ({
  useCheckMutations: () => ({ save: vi.fn(), reset: vi.fn(), deleteAllOverrides: vi.fn(), isSaving: false }),
}));
// The dialog a control opened, by its kind.
vi.mock('./check-dialogs', () => ({
  CheckDialogs: ({ dialog }: { dialog: { kind: string } | null }) =>
    dialog ? <output data-dialog={dialog.kind} /> : null,
}));

const { title, enabledScopeType: _scope, ...fields } = NODE;
const CHECK = {
  ...fields,
  name: title,
  enabledSetForAllDevices: false,
  parameters: NODE.parameters.map(parameter => ({ ...parameter, setForAllDevices: false })),
} as unknown as Check;
/** The same check with its default changed: Edit moves into a menu that can also reset it. */
const CHANGED = {
  ...CHECK,
  parameters: CHECK.parameters.map(parameter => ({ ...parameter, setForAllDevices: true })),
};
const EXCEPTION = {
  id: 'o1',
  scopeType: 'CUSTOMER',
  scopeId: 'org-1',
  name: 'Northwind',
  enabled: null,
  parameters: { minHealthPercent: 60 },
  deviceCount: 3,
  updatedAt: null,
  updatedBy: null,
} as unknown as CheckOverride;

/** `/me` not read yet, with roles off or not known: `requires` reads as met, as it does everywhere. */
const PENDING = { roles: 'off', admin: 'loading', met: true } as const;
const READER = { roles: 'on', admin: 'denied', met: false } as const;
const ROLES_OFF_READER = { roles: 'off', admin: 'denied', met: true } as const;

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  Object.assign(gates, { roles: 'on', admin: 'allowed', met: true });
});

afterEach(() => {
  unmountAll();
  answerTableFlag('loading');
});

function Access() {
  const { shown, pending, requires } = useCheckEditAccess();
  return <output>{JSON.stringify({ shown, pending, met: requires.met })}</output>;
}

function renderAccess(state: Partial<typeof gates>) {
  Object.assign(gates, state);
  return JSON.parse(mount(<Access />).container.textContent ?? '');
}

/** Every menu on the page, opened one after another: its rows by label, each with whether it is disabled. */
function menuRows(container: HTMLElement): Record<string, boolean> {
  const rows: Record<string, boolean> = {};
  for (const trigger of container.querySelectorAll('button[aria-haspopup="menu"]')) {
    act(() => {
      trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
    });
    for (const row of document.querySelectorAll('[role="menuitem"]')) {
      const label = row.textContent?.replace('Needs MONITORING_MANAGE', ' (reason)') ?? '';
      rows[label] = row.getAttribute('aria-disabled') === 'true';
    }
    act(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
  }
  return rows;
}

const switchOf = (container: HTMLElement) => container.querySelector<HTMLButtonElement>('[role="switch"]');
const buttonOf = (container: HTMLElement, label: string) =>
  [...container.querySelectorAll('button')].find(button => button.textContent === label);
/** The controls inside a focusable box, where a reason is read from. */
const withReason = (container: HTMLElement) => container.querySelectorAll('span[tabindex="0"]').length;
const openDialog = (container: HTMLElement) =>
  container.querySelector<HTMLOutputElement>('output[data-dialog]')?.dataset.dialog ?? null;

describe('useCheckEditAccess', () => {
  it('shows the edit controls to a reader with roles on, unmet without Manage on Monitoring', () => {
    expect(renderAccess(READER)).toEqual({ shown: true, pending: false, met: false });
  });

  it('hides them from a non-admin with roles off, as before', () => {
    expect(renderAccess(ROLES_OFF_READER).shown).toBe(false);
  });

  it('is pending, not allowed, until the roles gate and `/me` answer', () => {
    expect(renderAccess({ roles: 'loading', admin: 'loading' })).toEqual({ shown: true, pending: true, met: true });
    expect(renderAccess(PENDING)).toEqual({ shown: true, pending: true, met: true });
    expect(renderAccess({ admin: 'allowed' }).pending).toBe(false);
  });
});

describe("a check's page", () => {
  function page(state: Partial<typeof gates>, check = CHECK) {
    Object.assign(gates, state);
    return mount(<CheckPageContent check={check} overrides={[EXCEPTION]} />).container;
  }

  /** A click on the exception's row, which edits it. */
  function clickException(container: HTMLElement) {
    const name = [...container.querySelectorAll('span, div')].find(
      element => element.childElementCount === 0 && element.textContent === 'Northwind',
    );
    if (!name) throw new Error('no exception row');
    act(() => (name as HTMLElement).click());
  }

  it('with Manage on Monitoring every control acts, and a click on an exception edits it', () => {
    const container = page({});
    expect(switchOf(container)?.disabled).toBe(false);
    expect(buttonOf(container, 'Edit')?.disabled).toBe(false);
    expect(buttonOf(container, 'Add Exception')?.disabled).toBe(false);
    expect(menuRows(container)).toEqual({
      'Delete All Exceptions': false,
      Edit: false,
      'Open Devices': false,
      Delete: false,
    });
    clickException(container);
    expect(openDialog(container)).toBe('override');
  });

  it('while the answer is pending every control is disabled with no reason, and a row click edits nothing', () => {
    const container = page(PENDING);
    expect(switchOf(container)?.disabled).toBe(true);
    expect(buttonOf(container, 'Edit')?.disabled).toBe(true);
    expect(buttonOf(container, 'Add Exception')?.disabled).toBe(true);
    expect(withReason(container)).toBe(0);
    expect(menuRows(container)).toEqual({
      'Delete All Exceptions': true,
      Edit: true,
      'Open Devices': false,
      Delete: true,
    });
    clickException(container);
    expect(openDialog(container)).toBeNull();
  });

  it('holds Edit and Reset of a changed default the same way', () => {
    expect(menuRows(page(PENDING, CHANGED))).toMatchObject({ 'Reset to default': true });
    unmountAll();
    expect(menuRows(page(READER, CHANGED))).toMatchObject({ 'Reset to default (reason)': true });
    unmountAll();
    expect(menuRows(page({ roles: 'on', admin: 'allowed', met: true }, CHANGED))).toMatchObject({
      'Reset to default': false,
    });
  });

  it('without it every control is disabled with the reason, and a row click edits nothing', () => {
    const container = page(READER);
    expect(switchOf(container)?.disabled).toBe(true);
    expect(buttonOf(container, 'Edit')?.disabled).toBe(true);
    expect(buttonOf(container, 'Add Exception')?.disabled).toBe(true);
    expect(withReason(container)).toBe(3);
    expect(menuRows(container)).toEqual({
      'Delete All Exceptions (reason)': true,
      'Edit (reason)': true,
      'Open Devices': false,
      'Delete (reason)': true,
    });
    clickException(container);
    expect(openDialog(container)).toBeNull();
  });

  it('draws none of them for a non-admin with roles off, as before', () => {
    const container = page(ROLES_OFF_READER);
    expect(switchOf(container)?.disabled).toBe(true);
    expect(buttonOf(container, 'Edit')).toBeUndefined();
    expect(buttonOf(container, 'Add Exception')).toBeUndefined();
    expect(menuRows(container)).toEqual({});
  });
});

describe('the checks list', () => {
  function list(state: Partial<typeof gates>) {
    Object.assign(gates, state);
    return mount(<ChecksList />).container;
  }

  it('with Manage on Monitoring the row switches the check, edits its default and adds an exception', () => {
    const container = list({});
    expect(menuRows(container)).toEqual({ 'Edit Default': false, 'Add Exception': false });
    act(() => switchOf(container)?.click());
    expect(openDialog(container)).toBe('turn-off');
  });

  it('while the answer is pending the switch and the menu are disabled with no reason', () => {
    const container = list(PENDING);
    expect(switchOf(container)?.disabled).toBe(true);
    expect(withReason(container)).toBe(0);
    expect(menuRows(container)).toEqual({ 'Edit Default': true, 'Add Exception': true });
  });

  it('without it they are disabled with the reason', () => {
    const container = list(READER);
    expect(switchOf(container)?.disabled).toBe(true);
    expect(withReason(container)).toBe(1);
    expect(menuRows(container)).toEqual({ 'Edit Default (reason)': true, 'Add Exception (reason)': true });
  });
});
