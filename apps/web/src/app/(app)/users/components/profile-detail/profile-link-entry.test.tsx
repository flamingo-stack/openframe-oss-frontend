/**
 * Where the join wizard opens from on a person's page (17tkuw6e7w1, F13, FL5): Link Accounts in the title and Link on
 * a "Not linked" card, neither for a profile marked Not a person; and the Overview's note of a join (F137).
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const answers = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRouter: () => router,
  usePathname: () => '/users/details',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn() }),
}));
// The components read plain data: a fragment key is its data, and a query answers from `answers` by its name.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => ({
      name: /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '',
    }),
    useFragment: (_fragment: unknown, key: unknown) => key,
    useLazyLoadQuery: (query: { name: string }) => answers.current[query.name],
    useMutation: () => [vi.fn(), false],
    // Not a person and Unlink reload the person after a refusal; nothing here refuses, so no store is read.
    useRelayEnvironment: () => ({}),
  };
});
// The stand-in `useLazyLoadQuery` above answers the lists' reads too (the hook's lost-page reread needs a real store).
vi.mock('@/app/hooks/use-store-and-network-query', () => import('@/app/hooks/use-store-and-network-query.fixtures'));

import { ProfileAccountsTab } from './profile-accounts-tab';
import { ProfileJoinNote } from './profile-join-note';
import { LINK_ACCOUNTS_LABEL, ProfileTitle } from './profile-title';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

let container: HTMLDivElement;
let root: Root;

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
async function render(element: React.ReactElement) {
  act(() => root.render(element));
  await settle();
}
const buttons = (label: string) =>
  [...container.querySelectorAll('button')].filter(
    element => element.textContent?.trim() === label || element.getAttribute('aria-label') === label,
  );

beforeEach(() => {
  answers.current = {};
  router.push.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const titleProfile = (notAPerson: boolean) =>
  ({
    id: 'p-ana',
    displayName: 'Ana Brooks',
    jobTitle: null,
    deprovisionedSince: null,
    notAPerson,
    linkedAccounts: [],
  }) as never;

describe('Link Accounts in the title (F13)', () => {
  it('opens the wizard for the person', async () => {
    await render(<ProfileTitle profile={titleProfile(false)} account={null} />);

    const [link] = buttons(LINK_ACCOUNTS_LABEL);
    expect(link).toBeTruthy();
    act(() => link?.click());
    expect(router.push).toHaveBeenCalledWith('/users/link?id=p-ana');
  });

  it('is not offered for a profile marked Not a person', async () => {
    await render(<ProfileTitle profile={titleProfile(true)} account={null} />);
    expect(buttons(LINK_ACCOUNTS_LABEL)).toHaveLength(0);
  });
});

describe('Link on a "Not linked" card (FL5)', () => {
  const accountsProfile = (notAPerson: boolean) =>
    ({ id: 'p-ana', notAPerson, customers: [{ organizationId: 'org-1' }], linkedAccounts: [], devices: [] }) as never;

  beforeEach(() => {
    answers.current.profileAccountsTabConnectionsQuery = {
      directoryConnections: {
        edges: [
          {
            node: {
              id: 'c-1',
              name: 'Brooks Microsoft 365',
              provider: 'MICROSOFT_365',
              customers: [{ organizationId: 'org-1' }],
            },
          },
        ],
      },
    };
  });

  it('opens the wizard for the person', async () => {
    await render(<ProfileAccountsTab profile={accountsProfile(false)} />);

    const [link] = buttons('Link an account of Brooks Microsoft 365');
    expect(link).toBeTruthy();
    act(() => link?.click());
    expect(router.push).toHaveBeenCalledWith('/users/link?id=p-ana');
  });

  it('is not offered for a profile marked Not a person', async () => {
    await render(<ProfileAccountsTab profile={accountsProfile(true)} />);
    expect(container.textContent).toContain('Brooks Microsoft 365');
    expect(buttons('Link an account of Brooks Microsoft 365')).toHaveLength(0);
  });
});

describe('the note of a join (F137)', () => {
  const row = (id: string, action: string, details: { key: string; value: string }[]) => ({
    node: {
      id,
      at: '2026-12-16T10:00:00Z',
      action,
      actor: { firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.test' },
      details,
    },
  });

  it('names the profile that was joined in, and who joined it', async () => {
    answers.current.profileJoinNoteQuery = {
      accessChanges: {
        edges: [
          row('a2', 'PROFILE_UPDATED', []),
          row('a1', 'PROFILES_JOINED', [{ key: 'foldedName', value: 'Anastasia Brooks' }]),
        ],
      },
    };
    await render(<ProfileJoinNote profileId="p-ana" />);

    expect(container.textContent).toMatch(/^Joined with Anastasia Brooks on .+ by Kai Novak\.$/);
  });

  it('says nothing for a person never joined', async () => {
    answers.current.profileJoinNoteQuery = { accessChanges: { edges: [row('a1', 'CONTACT_ADDED', [])] } };
    await render(<ProfileJoinNote profileId="p-ana" />);

    expect(container.textContent).toBe('');
  });
});
