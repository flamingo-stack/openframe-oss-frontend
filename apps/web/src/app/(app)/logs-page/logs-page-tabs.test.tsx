/**
 * The Logs page and its tabs: "Logs | Audit log" where the audit log is on (a SaaS tenant, the `audit-log` flag and the
 * data table grid), the Logs tab alone elsewhere. Over the real page, both real tables and a fake network.
 *
 * What matters:
 * - where the audit log is off the page is the Logs tab as it always was: no tab bar, its search, its unprefixed keys
 * - while the gates are read the Logs tab has no bar (one that then goes would move the page), a link to a tab beside it
 *   keeps the bar's place in its loading form, and the audit list reads nothing
 * - the Audit log tab reads its own `audit…` keys, never the Logs tab's `search` / `cursor`, and says what it can reach
 * - the Audit log tab's note says who sees the log and that viewing it is an event too
 * - a tab switch is a new history entry that drops the other tab's params (the refresh interval stays)
 * - the header's Refresh acts on the open tab, and after a failed read it is that tab's retry
 * - the Access changes tab is there where client identity is on (with the audit log or without it), and nowhere else:
 *   one line per change with its actor, narrowed by customer only, its own `access…` keys
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {} }));
const env = vi.hoisted(() => ({ appMode: 'saas-tenant' as 'saas-tenant' | 'oss-tenant' }));

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The audit log needs a SaaS tenant; the OSS tenant has none.
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => env.appMode } };
});
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('./components/log-drawer-details', () => ({ LogDrawerDetails: () => null }));
vi.mock('@/app/components/shared/log-drawer-device-card', () => ({ logDrawerDeviceCard: () => null }));
// The customer picker reads its options over REST; here it is one button that picks Acme.
vi.mock('@/app/(app)/tickets/components/organization-filter', () => ({
  OrganizationFilter: ({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) => (
    <button type="button" data-picked={value.join(',')} onClick={() => onChange([...value, 'org-1'])}>
      Pick Acme
    </button>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span data-agent-mark />,
}));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/logsTableRelayQuery.graphql'),
    import('@/__generated__/logCopyButton_log.graphql'),
    import('@/__generated__/logCopyButtonQuery.graphql'),
    import('@/__generated__/auditLogTableQuery.graphql'),
    import('@/__generated__/auditRow_event.graphql'),
    import('@/__generated__/useAuditLogFacetsQuery.graphql'),
    import('@/__generated__/accessChangesTableQuery.graphql'),
    import('@/__generated__/accessChangeRow_change.graphql'),
  ]);
  const names = [
    'logsTableRelayQuery',
    'logCopyButton_log',
    'logCopyButtonQuery',
    'auditLogTableQuery',
    'auditRow_event',
    'useAuditLogFacetsQuery',
    'accessChangesTableQuery',
    'accessChangeRow_change',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { ACCESS_CHANGES_SUBTITLE } from './access-changes/components/access-changes-list';
import { AUDIT_SEARCH_PLACEHOLDER } from './audit/lib/audit-filters';
import {
  ACCESS_CHANGES_TAB_TOOLTIP,
  AUDIT_LOG_SUBTITLE,
  AUDIT_LOG_TAB_TOOLTIP,
  LogsPageTabBar,
} from './components/logs-page-tabs';
import Logs from './page';

const LOGS_PAGE = {
  logs: {
    edges: [
      {
        node: {
          id: 'log-1',
          toolEventId: 'evt-log-1',
          eventType: 'login',
          ingestDay: '2026-11-18',
          toolType: 'FLEET_MDM',
          severity: 'INFO',
          deviceId: 'm-1',
          hostname: 'reception-01',
          nickname: null,
          organizationId: 'org-1',
          organizationName: 'Acme Logistics',
          summary: 'Sign-in from the office network',
          timestamp: '2026-11-18T10:15:00Z',
        },
      },
    ],
    pageInfo: { startCursor: 'c-1', endCursor: 'c-1', hasNextPage: false, hasPreviousPage: false },
  },
  logFilters: { toolTypes: ['FLEET_MDM'], severities: ['INFO'], organizations: [{ id: 'org-1', name: 'Acme' }] },
};

const AUDIT_PAGE = {
  auditEvents: {
    edges: [
      {
        cursor: 'a-1',
        node: {
          id: 'AuditEvent:evt-1',
          eventId: 'evt-1',
          occurredAt: '2026-12-08T09:32:41Z',
          action: 'ticket.update',
          actionLabel: 'Ticket edited',
          outcome: 'SUCCESS',
          actorType: 'USER',
          actorName: 'Kai Novak',
          actorEmail: null,
          onBehalfOfName: null,
          sourceIp: null,
          originTool: null,
          correlationId: null,
          parentEventId: null,
          hasFailures: false,
          organizationId: null,
          organizationName: null,
          organization: null,
          deviceId: null,
          deviceName: null,
          device: null,
          targetType: 'TICKET',
          targetTypeLabel: 'Ticket',
          targetId: 'tkt-9',
          targetName: 'Printer offline',
        },
      },
    ],
    pageInfo: { startCursor: 'a-1', endCursor: 'a-1', hasNextPage: false, hasPreviousPage: false },
  },
  tenantInfo: { id: 'TenantInfo:1', name: 'Acme MSP' },
};

const ACCESS_PAGE = {
  accessChanges: {
    totalCount: 1,
    edges: [
      {
        node: {
          id: 'ac-1',
          at: '2026-12-10T09:30:00Z',
          action: 'DIRECTORY_ACCOUNT_UNLINKED',
          actorType: 'TECHNICIAN',
          actor: { id: 'User:u-1', firstName: 'Kai', lastName: 'Novak', email: 'kai@msp.example' },
          person: { id: 'p-7' },
          personName: 'Priya Shah',
          customers: [{ id: 'Organization:org-1', name: 'Acme' }],
          details: [
            { key: 'system', value: 'MICROSOFT_365' },
            { key: 'signInName', value: 'priya@acme.example' },
            { key: 'reason', value: 'HAND' },
          ],
        },
      },
    ],
    pageInfo: { startCursor: 'x-1', endCursor: 'x-1', hasNextPage: false, hasPreviousPage: false },
  },
};

interface SeenRequest {
  name: string;
  variables: Record<string, unknown>;
}

let requests: SeenRequest[] = [];
/** The tables' reads that fail: a failure here is a thrown network error, as a 502 is. */
let failing = new Set<string>();
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (failing.has(request.name)) throw new Error('502 Bad Gateway');
      if (request.name === 'logsTableRelayQuery') return { data: LOGS_PAGE as never };
      if (request.name === 'auditLogTableQuery') return { data: AUDIT_PAGE as never };
      if (request.name === 'accessChangesTableQuery') return { data: ACCESS_PAGE as never };
      return { data: {} as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

/** The server's flags: answered (grid, audit log and client identity each on or off), or not yet. */
function answerFlags(answer: { grid: boolean; audit: boolean; identity?: boolean } | 'loading') {
  const store = useFeatureFlagsStore.getState();
  store.reset();
  if (answer === 'loading') return;
  const identity = answer.identity ?? false;
  store.setFlags([
    { name: 'data-table-grid', enabled: answer.grid },
    { name: 'audit-log', enabled: answer.audit },
    // Client identity is on only with Tenant Management phase 2 (`useClientIdentityGate`).
    { name: 'tenant-management', enabled: identity },
    { name: 'tenant-management-v2', enabled: identity },
    { name: 'client-identity', enabled: identity },
  ]);
}

const openAt = (search = '') => window.history.replaceState(null, '', `/logs-page${search}`);
const logReads = () => requests.filter(request => request.name === 'logsTableRelayQuery');
const auditReads = () => requests.filter(request => request.name === 'auditLogTableQuery');
const accessReads = () => requests.filter(request => request.name === 'accessChangesTableQuery');
const urlParams = () => new URLSearchParams(window.location.search);
const buttons = () => [...container.querySelectorAll('button')];
/** A tab of the bar, by the start of its text (the Audit log tab carries its "New" stamp after the label). */
const tab = (label: string) => buttons().find(element => element.textContent?.trim().startsWith(label));
const button = (label: string) =>
  buttons().find(element => element.getAttribute('aria-label') === label || element.textContent?.trim() === label);
const click = async (element: Element | undefined) => {
  expect(element).toBeTruthy();
  act(() => (element as HTMLElement).click());
  await settle();
};
async function pushedWhile(run: () => Promise<void>): Promise<URLSearchParams[]> {
  const pushState = vi.spyOn(window.history, 'pushState');
  try {
    await run();
    return pushState.mock.calls.map(([, , url]) => new URL(String(url), window.location.href).searchParams);
  } finally {
    pushState.mockRestore();
  }
}

beforeEach(() => {
  env.appMode = 'saas-tenant';
  answerFlags({ grid: true, audit: true });
  stubLayoutApis();
  openAt();
  requests = [];
  failing = new Set();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerFlags('loading');
  vi.restoreAllMocks();
});

describe('the Logs page', () => {
  it('is the Logs tab as it always was where the audit log is off: no tab bar, its search, its own keys', async () => {
    env.appMode = 'oss-tenant';
    answerFlags({ grid: false, audit: true });
    openAt('?search=disk&tab=audit');
    await render(<Logs />);

    expect(tab('Audit log')).toBeUndefined();
    expect(container.textContent).not.toContain('Audit log');
    expect(button('Refresh')).toBeTruthy();
    expect(container.querySelector<HTMLInputElement>('input[placeholder="Search for Logs"]')?.value).toBe('disk');
    expect(container.textContent).toContain('Sign-in from the office network');
    expect(logReads()[0]?.variables).toMatchObject({ search: 'disk' });
    expect(auditReads()).toHaveLength(0);
  });

  it('has no Audit log tab where the flag is off on a SaaS tenant', async () => {
    answerFlags({ grid: true, audit: false });
    await render(<Logs />);

    expect(tab('Audit log')).toBeUndefined();
    expect(logReads()).toHaveLength(1);
  });

  it('draws no Audit log tab while the gate is read, and the audit list reads nothing', async () => {
    answerFlags('loading');
    openAt('?tab=audit');
    await render(<Logs />);

    expect(tab('Audit log')).toBeUndefined();
    expect(container.textContent).not.toContain('Audit log');
    expect(auditReads()).toHaveLength(0);
  });

  it.each([
    ['logs', 'draws no bar on the Logs tab'],
    ['audit', 'keeps the place of the bar for a link to a tab beside Logs'],
  ] as const)('while the gates are read (?tab=%s) %s', async (open, _what) => {
    await render(
      <LogsPageTabBar gates={{ audit: 'loading', accessChanges: 'loading' }} tab={open} onTabChange={() => {}} />,
    );

    expect(container.innerHTML === '').toBe(open === 'logs');
  });

  it('shows Logs and Audit log (New) where it is on, the Logs tab first and open by default', async () => {
    await render(<Logs />);

    expect(tab('Logs')).toBeTruthy();
    expect(tab('Audit log')?.textContent).toContain('New');
    expect(container.textContent).not.toContain(AUDIT_LOG_SUBTITLE);
    expect(container.querySelector('input[placeholder="Search for Logs"]')).toBeTruthy();
    expect(logReads()).toHaveLength(1);
    expect(auditReads()).toHaveLength(0);
  });

  it('says on the Audit log tab who sees the log and that viewing it is an event too', async () => {
    await render(<Logs />);

    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    act(() => (tab('Audit log') as HTMLElement).focus());
    await settle();

    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(AUDIT_LOG_TAB_TOOLTIP);
  });

  it("reads the Audit log tab's own audit keys, never the Logs tab's, and says what the tab can reach", async () => {
    openAt('?tab=audit&auditSearch=kai&search=disk&cursor=c-9');
    await render(<Logs />);

    expect(container.textContent).toContain(AUDIT_LOG_SUBTITLE);
    expect(container.querySelector<HTMLInputElement>(`input[placeholder="${AUDIT_SEARCH_PLACEHOLDER}"]`)?.value).toBe(
      'kai',
    );
    expect(auditReads()[0]?.variables).toMatchObject({ search: 'kai', after: null });
    expect(logReads()).toHaveLength(0);
  });

  it("drops the Logs tab's params on a switch to the Audit log tab, in a new history entry, and keeps the interval", async () => {
    openAt('?search=disk&severities=ERROR&cursor=c-2&page=2&refresh=60');
    await render(<Logs />);

    const pushed = await pushedWhile(() => click(tab('Audit log')));

    expect(pushed).toHaveLength(1);
    expect(urlParams().get('tab')).toBe('audit');
    for (const key of ['search', 'severities', 'cursor', 'page']) expect(urlParams().has(key)).toBe(false);
    expect(urlParams().get('refresh')).toBe('60');
    expect(auditReads()[0]?.variables).toMatchObject({ search: null, after: null });
  });

  it("drops the Audit log tab's params on a switch back to Logs", async () => {
    openAt('?tab=audit&auditSearch=kai&auditActor=MINGO&auditCursor=a-9&auditPage=2&auditTime=7d');
    await render(<Logs />);

    await click(tab('Logs'));

    expect([...urlParams().keys()]).toEqual([]);
    expect(container.querySelector('input[placeholder="Search for Logs"]')).toBeTruthy();
  });

  it('refreshes the open tab only', async () => {
    openAt('?tab=audit');
    await render(<Logs />);
    requests = [];

    await click(button('Refresh'));

    expect(auditReads()).toHaveLength(1);
    expect(logReads()).toHaveLength(0);
  });

  it("retries the Logs table on the header's Refresh after its read failed", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    failing.add('logsTableRelayQuery');
    await render(<Logs />);
    expect(container.textContent).toContain("Couldn't load logs.");
    expect(container.textContent).not.toContain('Sign-in from the office network');

    failing.delete('logsTableRelayQuery');
    requests = [];
    await click(button('Refresh'));

    expect(logReads()).toHaveLength(1);
    expect(container.textContent).toContain('Sign-in from the office network');
    expect(container.textContent).not.toContain("Couldn't load logs.");
  });

  it("retries the audit list on the header's Refresh after its read failed", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    failing.add('auditLogTableQuery');
    openAt('?tab=audit');
    await render(<Logs />);
    expect(container.textContent).toContain("Couldn't load the audit log.");

    failing.delete('auditLogTableQuery');
    requests = [];
    await click(button('Refresh'));

    expect(auditReads()).toHaveLength(1);
    expect(container.textContent).toContain('Ticket edited');
    expect(container.textContent).not.toContain("Couldn't load the audit log.");
  });

  describe('the Access changes tab', () => {
    it('is not there where client identity is off, whatever the URL says', async () => {
      openAt('?tab=access-changes');
      await render(<Logs />);

      expect(tab('Access changes')).toBeUndefined();
      expect(accessReads()).toHaveLength(0);
      expect(logReads()).toHaveLength(1);
    });

    it('is there where client identity is on, with the audit log off: Logs and Access changes (New)', async () => {
      answerFlags({ grid: true, audit: false, identity: true });
      await render(<Logs />);

      expect(tab('Logs')).toBeTruthy();
      expect(tab('Audit log')).toBeUndefined();
      expect(tab('Access changes')?.textContent).toContain('New');
      expect(accessReads()).toHaveLength(0);
    });

    it('says what it lists in its note', async () => {
      answerFlags({ grid: true, audit: true, identity: true });
      await render(<Logs />);

      act(() => (tab('Access changes') as HTMLElement).focus());
      await settle();

      expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(ACCESS_CHANGES_TAB_TOOLTIP);
    });

    it('lists one line per change with its actor, the whole tenant first', async () => {
      answerFlags({ grid: true, audit: true, identity: true });
      openAt('?tab=access-changes');
      await render(<Logs />);

      expect(container.textContent).toContain(ACCESS_CHANGES_SUBTITLE);
      expect(accessReads()[0]?.variables).toMatchObject({ organizationId: null, after: null });
      for (const text of ['Account unlinked', 'Kai Novak', 'Priya Shah', 'Acme', 'priya@acme.example']) {
        expect(container.textContent).toContain(text);
      }
      expect(logReads()).toHaveLength(0);
    });

    it('narrows by customer, under its own access keys', async () => {
      answerFlags({ grid: true, audit: true, identity: true });
      openAt('?tab=access-changes');
      await render(<Logs />);
      requests = [];

      await click(button('Pick Acme'));

      expect(urlParams().get('accessCustomer')).toBe('org-1');
      expect(accessReads().at(-1)?.variables).toMatchObject({ organizationId: 'org-1', after: null });
    });

    it("drops its customer on a switch to another tab, and the header's Refresh reads it again", async () => {
      answerFlags({ grid: true, audit: true, identity: true });
      openAt('?tab=access-changes&accessCustomer=org-1');
      await render(<Logs />);
      expect(accessReads()[0]?.variables).toMatchObject({ organizationId: 'org-1' });
      requests = [];

      await click(button('Refresh'));
      expect(accessReads()).toHaveLength(1);
      expect(logReads()).toHaveLength(0);

      await click(tab('Logs'));
      expect(urlParams().has('accessCustomer')).toBe(false);
      expect(urlParams().has('tab')).toBe(false);
    });
  });
});
