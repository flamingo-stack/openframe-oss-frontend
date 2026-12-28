/**
 * The person's title (Figma "IAM 20261225", 3.1, 3.4, 3.6, 7.1, 7.3): the line under the name, the one mark it has, one
 * edit button, and the "…" menu by who the person is.
 */
import type { TitleBlock } from '@flamingo-stack/openframe-frontend-core';
import { act, type ComponentProps, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type TitleProps = ComponentProps<typeof TitleBlock>;

const seen = vi.hoisted(() => ({ title: null as unknown, push: vi.fn(), suspend: vi.fn(), copy: vi.fn() }));
/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());

vi.mock('@flamingo-stack/openframe-frontend-core', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TitleBlock: (props: { titleAdornment?: ReactElement }) => {
    seen.title = props;
    return <div>{props.titleAdornment}</div>;
  },
}));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  readInlineData: (_fragment: unknown, key: unknown) => key,
  useMutation: () => [vi.fn(), false],
  useRelayEnvironment: () => ({}),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: seen.push, replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/users/details',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn() }),
  useCopyToClipboard: () => ({ copy: seen.copy, copied: false }),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('@/app/components/shared/confirm-dialog', () => ({
  ConfirmDialog: ({ open, title, onConfirm }: { open: boolean; title: string; onConfirm: () => void }) =>
    open ? <button onClick={onConfirm}>{title}</button> : null,
}));
vi.mock('../user-detail/use-suspend-user', () => ({
  useSuspendUser: () => ({ setSuspended: seen.suspend, isSaving: false }),
}));

import { ProfileTitle } from './profile-title';

let container: HTMLDivElement;
let root: Root;

const M365 = {
  id: 'a-1',
  source: 'MICROSOFT_365',
  status: 'ACTIVE',
  statusReason: null,
  readOnlyReasons: [],
  customers: [{ organization: { organizationId: 'org-1' } }],
  email: 'p.raman@northwind.example',
  signInName: 'p.raman@northwind.example',
};

const PRIYA = {
  id: 'p-1',
  displayName: 'Priya Raman',
  jobTitle: 'Operations Manager',
  email: 'p.raman@northwind.example' as string | null,
  deprovisionedSince: null,
  notAPerson: false,
  customers: [{ name: 'Northwind Logistics' }],
  devices: [],
  directoryAccounts: [M365],
  linkedAccounts: [{ id: 'l-1', system: 'MICROSOFT_365', state: 'ACTIVE' }],
};

function render(overrides: Partial<Record<keyof typeof PRIYA, unknown>> = {}): TitleProps {
  act(() => root.render(<ProfileTitle profile={{ ...PRIYA, ...overrides } as never} />));
  return seen.title as TitleProps;
}

const menu = (title: TitleProps) => title.menuActions?.flatMap(group => group.items) ?? [];
const labels = (title: TitleProps) => menu(title).map(item => item.label);
/** The items after the person's own two: what each account, then the profile, can have done to it. */
const accountItems = (title: TitleProps) => menu(title).slice(2);

beforeEach(() => {
  seen.push.mockReset();
  seen.suspend.mockReset();
  seen.copy.mockReset();
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ProfileTitle', () => {
  it('says who the person is and where, with no mark', () => {
    expect(render()).toMatchObject({ title: 'Priya Raman', subtitle: 'Operations Manager at Northwind Logistics' });
    expect(container.textContent).toBe('');
  });

  it('marks a deprovisioned person, and only them', () => {
    const { titleAdornment } = render({ deprovisionedSince: '2026-12-01T10:00:00Z' });
    expect(container.textContent).toBe('Deprovisioned');
    // Grey by the design of the title, not the red of the status columns.
    expect((titleAdornment as ReactElement<{ children: ReactElement }>).props.children.props).toMatchObject({
      variant: 'grey',
    });
    render({ notAPerson: true });
    expect(container.textContent).toBe('');
  });

  it('has one button: Edit User, or Edit Contact for a person with no directory link', () => {
    const user = render();
    expect(user.actions).toHaveLength(1);
    expect(user.actions?.[0]?.label).toBe('Edit User');
    act(() => user.actions?.[0]?.onClick?.());
    expect(seen.push).toHaveBeenCalledWith('/users/edit?id=p-1');

    expect(render({ linkedAccounts: [], directoryAccounts: [] }).actions?.map(action => action.label)).toEqual([
      'Edit Contact',
    ]);
  });
});

describe('the "…" menu', () => {
  it('starts with what acts on the person, then on each directory account by its name', () => {
    const google = { ...M365, id: 'a-2', source: 'GOOGLE_WORKSPACE', status: 'SUSPENDED' };
    const title = render({ directoryAccounts: [M365, google] });
    expect(labels(title)).toEqual([
      'Link Accounts',
      'Copy Email Address',
      'Suspend in Microsoft 365',
      'Unsuspend in Google Workspace',
      'Edit in Microsoft 365',
      'Edit in Google Workspace',
      'Move to Left Out',
    ]);
    expect(accountItems(title)[0]?.description).toBe('Blocks the Microsoft 365 account.');
  });

  it('opens Link Accounts for the person, and copies their address', () => {
    const [link, copy] = menu(render());
    act(() => link?.onClick?.());
    expect(seen.push).toHaveBeenCalledWith('/users/link?id=p-1');
    act(() => copy?.onClick?.());
    expect(seen.copy).toHaveBeenCalledWith('p.raman@northwind.example');
  });

  it('has no Copy Email Address without an address, and no Link Accounts for one marked not a person', () => {
    expect(labels(render({ email: null }))).not.toContain('Copy Email Address');
    expect(labels(render({ notAPerson: true })).slice(0, 2)).toEqual([
      'Copy Email Address',
      'Suspend in Microsoft 365',
    ]);
  });

  it('offers no Suspend on an OpenFrame account, which has no provider to block it at', () => {
    const title = render({ directoryAccounts: [{ ...M365, source: 'OPENFRAME' }] });
    expect(labels(title).filter(label => /suspend/i.test(String(label)))).toEqual([]);
  });

  it('tells two accounts of one directory apart by their address', () => {
    const second = { ...M365, id: 'a-2', email: 'priya@acme.example', signInName: 'priya@acme.example' };
    const [first, other] = accountItems(render({ directoryAccounts: [M365, second] }));
    expect(first?.description).toBe('Blocks the Microsoft 365 account p.raman@northwind.example.');
    expect(other?.description).toBe('Blocks the Microsoft 365 account priya@acme.example.');
  });

  it('asks before Suspend, and gives access back at once', () => {
    const account = { accountId: 'a-1', organizationId: 'org-1', name: 'Priya Raman' };
    const [suspend] = accountItems(render());
    act(() => suspend?.onClick?.());
    expect(seen.suspend).not.toHaveBeenCalled();
    act(() => container.querySelector('button')?.click());
    expect(seen.suspend.mock.calls[0]?.slice(0, 2)).toEqual([account, true]);

    const [unsuspend] = accountItems(render({ directoryAccounts: [{ ...M365, status: 'SUSPENDED' }] }));
    act(() => unsuspend?.onClick?.());
    expect(seen.suspend.mock.calls[1]?.slice(0, 2)).toEqual([account, false]);
  });

  it('gives the reason in place of the hint for an account that takes no change', () => {
    const [suspend, edit] = accountItems(render({ directoryAccounts: [{ ...M365, customers: [] }] }));
    expect(suspend).toMatchObject({ disabled: true, requires: undefined });
    expect(edit).toMatchObject({ disabled: true, requires: undefined });
    expect(suspend?.description).not.toContain('Blocks');
    expect(edit?.description).not.toContain('Opens');
  });

  it('ends with Remove Contact for a contact, who has no account to act on', () => {
    expect(labels(render({ linkedAccounts: [], directoryAccounts: [] }))).toEqual([
      'Link Accounts',
      'Copy Email Address',
      'Remove Contact',
    ]);
  });

  it('has nothing more for a person whose links were all unlinked', () => {
    const title = render({
      directoryAccounts: [],
      linkedAccounts: [{ id: 'l-1', system: 'MICROSOFT_365', state: 'UNLINKED' }],
    });
    expect(labels(title)).toEqual(['Link Accounts', 'Copy Email Address']);
  });

  it('is off with the reason without Manage on Cloud tenants, the button too', () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    const title = render();
    const unmet = { met: false, reason: 'Needs CLOUD_TENANTS_MANAGE' };
    expect(title.actions?.[0]).toMatchObject({ requires: unmet });
    // A copy changes nothing, so it needs no more than the page.
    expect(menu(title).map(item => item.requires)).toEqual([unmet, undefined, unmet, unmet, unmet]);
  });
});
