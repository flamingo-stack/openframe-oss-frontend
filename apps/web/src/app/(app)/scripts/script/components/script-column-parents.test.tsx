/**
 * The header breadcrumbs of the pages under a script (CU-17tkuw6dnq7): Run Script and Script Execution Details sit
 * under the script's page, named by the script (the name the page already reads). A page whose record failed to load
 * keeps its title after the section, with no level for what it could not read (CU-17tkuw6egnj).
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';

// RBAC (CU-17tkuw6b73x): roles off, every action's requirement met, as before.
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: () => ({ met: true, reason: '' }),
}));
const relay = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  /** Thrown by the read instead of answering: a request that failed. */
  error: null as Error | null,
  /** The `fetchKey` of every read, in order: a retry must re-issue the request with a new one. */
  fetchKeys: [] as unknown[],
  loadingScope: false,
}));

/** Where each Back goes when nothing is behind it, in render order. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

const nav = vi.hoisted(() => ({ id: '' }));

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does. A declaration, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({ children, title, backButton }: { children?: ReactNode; title?: string; backButton?: Back }) {
  useHandColumnBack(backButton, { title });
  return <div>{children}</div>;
}

function TitleBlockMock({ title, loading, backButton }: { title?: string; loading?: boolean; backButton?: Back }) {
  useHandColumnBack(backButton, { title, loading });
  return null;
}

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  NotFoundError: () => null,
  PageLayout: PageLayoutMock,
  ScriptArguments: () => null,
  Tag: () => null,
  TitleBlock: TitleBlockMock,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingSuspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The real features barrel reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  CheckboxBlock: () => null,
  Input: () => null,
  Label: () => null,
  LoadingScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
  TabNavigation: () => null,
  useLoadingScope: () => relay.loadingScope,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ExecutionSourceBadge: () => null,
  ExecutionStatusCell: () => null,
  ScriptExecutionResult: () => null,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async () => {
  const { fakeCopyToClipboard } = await import('@/lib/__tests__/fake-copy-to-clipboard');
  const toast = () => {};
  return { useToast: () => ({ toast }), useCopyToClipboard: fakeCopyToClipboard(toast) };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams({ id: nav.id }),
}));
vi.mock('react-relay', () => ({
  fetchQuery: () => ({ subscribe: () => {} }),
  graphql: () => ({}),
  useLazyLoadQuery: (_query: unknown, _variables: unknown, options?: { fetchKey?: unknown }) => {
    relay.fetchKeys.push(options?.fetchKey);
    if (relay.error) throw relay.error;
    return relay.data;
  },
  useMutation: () => [() => {}, false],
  useRelayEnvironment: () => ({}),
}));
vi.mock('@/app/components/shared', async () => ({
  // The real boundary: the routes' failed reads land in it.
  ContentErrorBoundary: (await import('@/app/components/shared/content-error-boundary')).ContentErrorBoundary,
  NO_ITEMS: [],
  noop: () => {},
  // The real key: the boundary bumps it on Try Again.
  useRetryKey: (await import('@/app/components/shared/content-error-boundary')).useRetryKey,
  ValueText: () => null,
}));
vi.mock('@/app/components/shared/info-cell', () => ({ InfoCell: () => null }));
vi.mock('@/app/components/shared/device-selector', () => ({
  DEVICE_PICKER_TABLE_KEY: { runScript: 'run-script' },
  DeviceListPicker: () => null,
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('../../../mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('../../shared/components/initiator-identity', () => ({
  InitiatorIdentity: () => null,
  toInitiator: () => null,
}));
vi.mock('./execution-failure-notice', () => ({ ExecutionFailureNotice: () => null }));
vi.mock('./execution-started-modal', () => ({ ExecutionStartedModal: () => null }));
vi.mock('./script-summary-card', () => ({ ScriptSummaryCard: () => null }));
vi.mock('../hooks/use-script-archive', () => ({
  useScriptArchive: () => ({ setArchived: () => {}, isUnarchiving: false }),
}));
vi.mock('./script-detail-tabs', () => ({
  DETAIL_TABS: [],
  SCRIPT_DEFAULT_TAB: 'details',
  scriptTabBody: () => () => null,
}));

import ScriptDetailsPage from '../../details/page';
import RunScriptPage from '../../details/run/page';
import ScriptExecutionDetailsPage from '../../executions/page';
import { RunScriptView } from './run-script-view';
import { SCRIPT_DETAILS_TITLE } from './script-details-title';
import { ScriptDetailsView } from './script-details-view';
import { ScriptExecutionDetailsView } from './script-execution-details-view';

const SCRIPT_ID = ensureGlobalIdForType('Script', '7');

/** The ticket's repro: an execution id that names no execution (`ScriptExecution:bogus`). */
const BOGUS_EXECUTION_ID = 'U2NyaXB0RXhlY3V0aW9uOmJvZ3Vz';

const SCRIPT = {
  name: 'Clear temp files',
  description: null,
  shell: 'POWERSHELL',
  supportedPlatforms: ['WINDOWS'],
  author: null,
  defaultArgs: [],
  envVars: [],
  defaultTimeoutSeconds: 90,
  privilegeLevel: 'ADMIN',
};

const EXECUTION = {
  executionId: 'exec-1',
  scriptId: '7',
  scriptName: 'Clear temp files',
  status: 'SUCCESS',
  failureReason: null,
  privilegeLevel: 'ADMIN',
  exitCode: 0,
  executionTimeMs: 1200,
  dispatchedAt: '2026-12-01T09:30:00Z',
  finishedAt: '2026-12-01T09:30:01Z',
  stdout: 'done',
  stderr: null,
  error: null,
  source: null,
  initiator: null,
  machine: { machineId: 'machine-1', nickname: null, hostname: 'flamingo-mac', timezone: null, organization: null },
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  relay.data = { script: SCRIPT, node: EXECUTION };
  relay.error = null;
  relay.fetchKeys = [];
  relay.loadingScope = false;
  safeBack.fallbacks = [];
  nav.id = '';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

/** The failed page's Try Again button. */
function tryAgain(page: HTMLElement): HTMLButtonElement {
  const button = [...page.querySelectorAll('button')].find(b => b.textContent?.includes('Try Again'));
  if (!button) throw new Error('no Try Again button');
  return button;
}

describe('Run Script header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the script, by its name, above Run Script', () => {
    render(<RunScriptView scriptId={SCRIPT_ID} />);
    expect(readCrumbs(container)).toEqual({
      title: 'Run Script',
      titleLoading: false,
      parents: [{ label: 'Clear temp files', href: routes.scripts.details(SCRIPT_ID) }],
    });
  });

  it('a bar while the script is read', () => {
    relay.loadingScope = true;
    render(<RunScriptView scriptId={SCRIPT_ID} />);
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.scripts.details(SCRIPT_ID), loading: true },
    ]);
  });

  it('a script that is not there: "Run Script" after the section, the bar gone (CU-17tkuw6egnj)', () => {
    relay.loadingScope = true;
    render(<RunScriptView scriptId={SCRIPT_ID} />);
    relay.loadingScope = false;
    relay.data = { script: null };
    render(<RunScriptView scriptId={SCRIPT_ID} />);
    expect(readCrumbs(container)).toEqual({ title: 'Run Script', titleLoading: false, parents: [] });
    // Back's way out is the list, not the missing script's page.
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });

  it('a script that could not be read (an id that names none throws): the same, not the app-wide error page (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: Resource Not Found');
    nav.id = '999999';
    render(<RunScriptPage />);
    expect(readCrumbs(container)).toEqual({ title: 'Run Script', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this script.");
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });

  it('Try Again reads the script again with a new fetch key, and the form comes back (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    nav.id = SCRIPT_ID;
    render(<RunScriptPage />);
    const failedKey = relay.fetchKeys.at(-1);
    relay.error = null;
    act(() => tryAgain(container).click());
    expect(relay.fetchKeys.at(-1)).not.toBe(failedKey);
    expect(readCrumbs(container)?.parents).toEqual([
      { label: 'Clear temp files', href: routes.scripts.details(SCRIPT_ID) },
    ]);
  });
});

describe('Script Details header breadcrumbs (CU-17tkuw6egnj)', () => {
  it("a script that is not there keeps the page's title after the section", () => {
    relay.data = { script: null };
    render(<ScriptDetailsView scriptId={SCRIPT_ID} />);
    expect(readCrumbs(container)).toEqual({ title: SCRIPT_DETAILS_TITLE, titleLoading: false, parents: [] });
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });

  it('a script that could not be read: the same, with the list as the way out', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    nav.id = SCRIPT_ID;
    render(<ScriptDetailsPage />);
    expect(readCrumbs(container)).toEqual({ title: SCRIPT_DETAILS_TITLE, titleLoading: false, parents: [] });
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });
});

describe('Script Execution Details header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it("the run's script, on its Executions tab, above the execution", () => {
    render(<ScriptExecutionDetailsView executionId="exec-1" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Script Execution Details',
      titleLoading: false,
      parents: [{ label: 'Clear temp files', href: routes.scripts.details(SCRIPT_ID, { tab: 'executions' }) }],
    });
  });

  it('a bar while the execution is read: its script is not known yet', () => {
    relay.loadingScope = true;
    render(<ScriptExecutionDetailsView executionId="exec-1" />);
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.scripts.list, loading: true }]);
  });

  it('no level for a run whose script is gone', () => {
    relay.data = { node: { ...EXECUTION, scriptId: null } };
    render(<ScriptExecutionDetailsView executionId="exec-1" />);
    expect(readCrumbs(container)?.parents).toEqual([]);
  });

  it('an execution that is not there: "Script Execution Details" after the section, the bar gone (CU-17tkuw6egnj)', () => {
    relay.loadingScope = true;
    render(<ScriptExecutionDetailsView executionId={BOGUS_EXECUTION_ID} />);
    relay.loadingScope = false;
    relay.data = { node: null };
    render(<ScriptExecutionDetailsView executionId={BOGUS_EXECUTION_ID} />);
    expect(readCrumbs(container)).toEqual({ title: 'Script Execution Details', titleLoading: false, parents: [] });
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });

  it('an execution that could not be read: the same (CU-17tkuw6egnj)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    nav.id = BOGUS_EXECUTION_ID;
    render(<ScriptExecutionDetailsPage />);
    expect(readCrumbs(container)).toEqual({ title: 'Script Execution Details', titleLoading: false, parents: [] });
    expect(safeBack.fallbacks.at(-1)).toBe(routes.scripts.list);
  });
});
