/**
 * OS & Updates for a person limited to some customers (CU-17tkuw6b742), over the real gates, session and flags. A
 * skipped update and the OS update settings are every customer's, so Skip, Allow, the settings switch and Incident
 * Defaults are disabled with the reason; Update All, which reaches the devices the person sees, works. Turn On for All
 * puts their devices in and leaves the shared setting alone. With every customer, or either flag off, all of it works.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { osUpdateDetail_osUpdate$key } from '@/__generated__/osUpdateDetail_osUpdate.graphql';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

interface Commit {
  name: string;
  variables: unknown;
  onCompleted: () => void;
}

const person = vi.hoisted((): TestPerson => ({ me: null }));
const relay = vi.hoisted(() => ({ data: {} as unknown, commits: [] as Commit[] }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// A fragment's ref is its data here, and a mutation is only noted: by its name, answered by the test.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<object>()),
  graphql: (strings: TemplateStringsArray) => /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1],
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  useLazyLoadQuery: () => relay.data,
  useMutation: (name: string) => [(config: Commit) => relay.commits.push({ ...config, name }), false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/software/os/update',
  useSearchParams: () => new URLSearchParams(),
}));
// What the page draws around the actions, and the lists of a ticket's fields, have tests of their own.
vi.mock('./update-detail/os-update-summary', () => ({ OsUpdateSummary: () => null }));
vi.mock('./shared/install-updates-modal', () => ({
  InstallUpdatesModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>the install dialog</p> : null),
}));
vi.mock('@/app/(app)/monitoring/profiles/profile-ticket-fields', () => ({
  ProfileTicketFields: ({ disabled, requires }: { disabled?: boolean; requires?: { met: boolean } }) => (
    <button type="button" disabled={disabled || requires?.met === false}>
      Default Status
    </button>
  ),
}));

import { AutoUpdateAllSetting } from './settings/auto-update-all-setting';
import { IncidentDefaultsSetting } from './settings/incident-defaults-setting';
import { TurnOnForAllPreview } from './shared/turn-on-for-all/turn-on-for-all-preview';
import { OsUpdateDetail } from './update-detail/os-update-detail';

const FLAGS = { 'incident-groups': true, roles: true, 'roles-customer-scope': true };
const REASON = 'Needs access to every customer';
const ROLE_REASON = 'Needs Manage on Software';

/** Who is not limited, and so sees what they see today. */
const UNLIMITED: [string, () => void][] = [
  ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
  ['limited, the customer scope off', () => answerFeatureFlags({ ...FLAGS, 'roles-customer-scope': false })],
  ['limited, roles off', () => answerFeatureFlags({ ...FLAGS, roles: false })],
];

const text = () => document.body.textContent ?? '';
const buttons = (label: string) =>
  [...document.querySelectorAll('button')].filter(button => button.textContent?.trim() === label);
const isOff = (element: Element) =>
  element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true';
/** The reason around a control, as the keyboard reads it. */
function reasonOn(control: Element | undefined) {
  const box = control?.closest<HTMLElement>('span[tabindex="0"]');
  if (!box) return null;
  act(() => box.focus());
  const reason = document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent ?? null;
  act(() => box.blur());
  return reason;
}
const commitsOf = (name: string) => relay.commits.filter(commit => commit.name === name);
/** The backend's answer to the last request of this name. */
const answer = (name: string) => act(() => commitsOf(name).at(-1)?.onCompleted());

beforeEach(() => {
  stubLayoutApis();
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
  relay.commits = [];
  toast.mockReset();
  person.me = limitedTo('own');
  answerFeatureFlags(FLAGS);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

const withoutManage = () =>
  void (person.me = { ...limitedTo('own'), permissions: everythingBut('SOFTWARE_MANAGE').permissions });

describe('an OS update', () => {
  const UPDATE = {
    id: 'update-1',
    identifier: 'KB1',
    displayName: 'Security Update',
    skippedAt: null as string | null,
    skippedByUser: null,
    exploited: true,
    pendingDeviceCount: 3,
    stability: {
      ratedDeviceCount: 4,
      worseDeviceCount: 2,
      blueScreenDeviceCount: 0,
      problem: true,
      installedTogether: [],
    },
  };
  const SKIPPED = { ...UPDATE, skippedAt: '2026-12-08T10:00:00Z' };
  const open = (update: typeof UPDATE) =>
    mount(<OsUpdateDetail update={update as unknown as osUpdateDetail_osUpdate$key} />);

  const found = async (selector: string) => {
    const read = () => [...document.querySelectorAll<HTMLElement>(selector)];
    await vi.waitFor(() => act(async () => expect(read()).not.toEqual([])));
    return read();
  };
  /** Opens the "…" menu the keyboard's way and returns its one item. Its code loads on demand, and then it answers. */
  async function menuItem() {
    // The header draws one for a wide page and one for a phone.
    const [trigger] = await found('button[aria-label="More actions"][aria-haspopup="menu"]');
    act(() => trigger.focus());
    act(
      () => void trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })),
    );
    const items = await found('[role="menuitem"]');
    expect(items).toHaveLength(1);
    return items[0];
  }

  it.each([
    ['Skip This Update', UPDATE, 'useSkipOsUpdateSkipMutation'],
    ['Allow This Update', SKIPPED, 'useSkipOsUpdateUnskipMutation'],
  ])('limited: %s is disabled with the reason, in the notice and in the menu', async (label, update, mutation) => {
    open(update);
    const [inNotice, ...others] = buttons(label);
    expect(others).toEqual([]);
    expect(inNotice.disabled).toBe(true);
    expect(reasonOn(inNotice)).toBe(REASON);
    act(() => inNotice.click());

    const item = await menuItem();
    expect(item.textContent).toContain(label);
    expect(item.textContent).toContain(REASON);
    expect(isOff(item)).toBe(true);
    await act(async () => item.click());
    expect(commitsOf(mutation)).toEqual([]);
  });

  it('limited: Update All opens the install dialog, from the header and from the notice', () => {
    open(UPDATE);
    const updateAll = buttons('Update All');
    expect(updateAll.length).toBeGreaterThanOrEqual(2);
    expect(updateAll.some(isOff)).toBe(false);
    act(() => updateAll[updateAll.length - 1].click());
    expect(text()).toContain('the install dialog');
  });

  it("limited and without Manage on Software: the role's reason on all of them", async () => {
    withoutManage();
    open(UPDATE);
    expect(buttons('Update All').every(isOff)).toBe(true);
    expect(reasonOn(buttons('Skip This Update')[0])).toBe(ROLE_REASON);
    expect((await menuItem()).textContent).toContain(ROLE_REASON);
  });

  it.each(UNLIMITED)('%s: Skip and Allow work, in the notice and in the menu', async (_name, change) => {
    change();
    const page = open(UPDATE);
    act(() => buttons('Skip This Update')[0].click());
    expect(commitsOf('useSkipOsUpdateSkipMutation')).toHaveLength(1);
    page.unmount();

    open(SKIPPED);
    const item = await menuItem();
    expect(isOff(item)).toBe(false);
    await act(async () => item.click());
    expect(commitsOf('useSkipOsUpdateUnskipMutation')).toHaveLength(1);
  });
});

describe('the OS update settings', () => {
  const settings = (addNewDevicesAutomatically: boolean) => ({
    osUpdateSettings: {
      addNewDevicesAutomatically,
      incidentDefaults: {
        createIncident: true,
        severity: 'HIGH',
        createTicket: true,
        ticketStatusId: null,
        ticketAssigneeId: null,
      },
    },
    osUpdatePolicies: [{ id: 'policy-1' }],
  });
  const onTurnOn = vi.fn();
  const openSwitch = () => mount(<AutoUpdateAllSetting onTurnOn={onTurnOn} revision={0} loading={false} />);
  const openDefaults = () => mount(<IncidentDefaultsSetting loading={false} />);
  const switches = () => [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
  const isOn = (element: Element) => element.getAttribute('aria-checked') === 'true';

  beforeEach(() => {
    onTurnOn.mockReset();
    relay.data = settings(true);
  });

  it.each([true, false])('limited: "Auto-update all devices" reads %s, disabled with the reason', stored => {
    relay.data = settings(stored);
    openSwitch();
    const [theSwitch] = switches();
    expect(isOn(theSwitch)).toBe(stored);
    expect(isOff(theSwitch)).toBe(true);
    expect(reasonOn(theSwitch)).toBe(REASON);
    act(() => theSwitch.click());
    expect(relay.commits).toEqual([]);
    expect(onTurnOn).not.toHaveBeenCalled();
  });

  it('limited: every one of the Incident Defaults is read, disabled with the reason', () => {
    openDefaults();
    const controls = [
      ...switches(),
      ...document.querySelectorAll<HTMLButtonElement>('[role="combobox"]'),
      ...buttons('Default Status'),
    ];
    expect(controls).toHaveLength(4);
    expect(switches().every(isOn)).toBe(true);
    expect(text()).toContain('High');
    for (const control of controls) {
      expect(isOff(control)).toBe(true);
      expect(reasonOn(control)).toBe(REASON);
      act(() => control.click());
    }
    expect(relay.commits).toEqual([]);
  });

  it("limited and without Manage on Software: the role's reason", () => {
    withoutManage();
    openSwitch();
    openDefaults();
    expect(switches().map(reasonOn)).toEqual([ROLE_REASON, ROLE_REASON, ROLE_REASON]);
  });

  it.each(UNLIMITED)('%s: both are saved', (_name, change) => {
    change();
    const setting = openSwitch();
    act(() => switches()[0].click());
    expect(commitsOf('useAddNewDevicesSettingMutation')).toHaveLength(1);
    setting.unmount();

    openDefaults();
    act(() => switches()[1].click());
    expect(relay.commits).toHaveLength(2);
  });
});

describe('Turn On for All', () => {
  const JOINS = {
    addedDeviceCount: 2,
    osUpdatePolicy: { id: 'policy-1', name: 'Workstations', enabled: true },
    newPolicy: null,
    addedDevices: { edges: [] },
  };
  const TURN_ON = 'useTurnOnForAllMutation';
  const SETTING = 'useAddNewDevicesSettingMutation';
  const done = vi.fn();

  function open(targets: unknown[]) {
    relay.data = {
      osUpdatePolicyTurnOnPreview: {
        targets,
        notManageableDeviceCount: 0,
        notManageableDevices: [],
        productTypeNotReportedDeviceCount: 0,
      },
      osUpdateSettings: { addNewDevicesAutomatically: false },
      osUpdatePolicies: [{ id: 'policy-1' }],
    };
    mount(<TurnOnForAllPreview organizationIds={[]} onClose={() => undefined} onTurnedOn={done} />);
    return buttons('Turn On for All')[0];
  }

  beforeEach(() => done.mockReset());

  it('limited: the devices join, with one message, and the shared setting is not sent', () => {
    const button = open([JOINS]);
    act(() => button.click());
    expect(commitsOf(TURN_ON)).toHaveLength(1);
    answer(TURN_ON);
    expect(commitsOf(SETTING)).toEqual([]);
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: '2 devices joined Workstations.', variant: 'success' }),
    );
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('limited, with only the shared setting left to turn on: disabled with the reason', () => {
    const button = open([]);
    expect(button.disabled).toBe(true);
    expect(reasonOn(button)).toBe(REASON);
    act(() => button.click());
    expect(relay.commits).toEqual([]);
  });

  it.each(UNLIMITED)('%s: the devices join and new ones will', (_name, change) => {
    change();
    const button = open([JOINS]);
    act(() => button.click());
    answer(TURN_ON);
    expect(commitsOf(SETTING).map(commit => commit.variables)).toEqual([
      { input: { addNewDevicesAutomatically: true } },
    ]);
    unmountAll();
    expect(open([]).disabled).toBe(false);
  });
});
