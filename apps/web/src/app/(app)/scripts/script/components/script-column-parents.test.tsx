/**
 * The header breadcrumbs of the pages under a script (CU-17tkuw6dnq7): Run Script and Script Execution Details sit
 * under the script's page, named by the script (the name the page already reads).
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';

const relay = vi.hoisted(() => ({ data: {} as Record<string, unknown>, loadingScope: false }));

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does. A declaration, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({ children, title, backButton }: { children?: ReactNode; title?: string; backButton?: Back }) {
  useHandColumnBack(backButton, { title });
  return <div>{children}</div>;
}

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  NotFoundError: () => null,
  PageLayout: PageLayoutMock,
  ScriptArguments: () => null,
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
  useLoadingScope: () => relay.loadingScope,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ExecutionSourceBadge: () => null,
  ExecutionStatusCell: () => null,
  ScriptExecutionResult: () => null,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock('react-relay', () => ({
  fetchQuery: () => ({ subscribe: () => {} }),
  graphql: () => ({}),
  useLazyLoadQuery: () => relay.data,
  useMutation: () => [() => {}, false],
  useRelayEnvironment: () => ({}),
}));
vi.mock('@/app/components/shared', () => ({ noop: () => {}, useRetryKey: () => 0 }));
vi.mock('@/app/components/shared/info-cell', () => ({ InfoCell: () => null }));
vi.mock('@/app/components/shared/device-selector', () => ({
  DEVICE_PICKER_TABLE_KEY: { runScript: 'run-script' },
  DeviceListPicker: () => null,
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('../../../mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('../../shared/components/initiator-identity', () => ({
  InitiatorIdentity: () => null,
  toInitiator: () => null,
}));
vi.mock('./execution-failure-notice', () => ({ ExecutionFailureNotice: () => null }));
vi.mock('./execution-started-modal', () => ({ ExecutionStartedModal: () => null }));
vi.mock('./script-summary-card', () => ({ ScriptSummaryCard: () => null }));

import { RunScriptView } from './run-script-view';
import { ScriptExecutionDetailsView } from './script-execution-details-view';

const SCRIPT_ID = ensureGlobalIdForType('Script', '7');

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
  relay.loadingScope = false;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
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
});
