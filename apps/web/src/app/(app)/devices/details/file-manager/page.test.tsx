/**
 * The file manager's header breadcrumbs (CU-17tkuw6dnq7): Devices / <device> / File Manager, the customer above the
 * device where the device page has it (CU-17tkuw6gty9), over the file manager and over the page's own states (a device
 * with no live MeshCentral connection).
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';

const device = vi.hoisted(() => ({
  state: { deviceDetails: null, isLoading: false, error: null } as {
    deviceDetails: unknown;
    isLoading: boolean;
    error: string | null;
    missing?: boolean;
  },
  /** In a loading scope: not known yet whether this person may open the page (`RemoteToolsGate`). */
  waiting: false,
  /** The agent the file manager was told to connect to, per render. */
  agents: [] as string[],
}));

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does. A declaration, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({ children, title, backButton }: { children?: ReactNode; title?: string; backButton?: Back }) {
  useHandColumnBack(backButton, { title });
  return <div>{children}</div>;
}

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({ Button: () => null, PageLayout: PageLayoutMock }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  LoadError: () => null,
  LoadingWhen: ({ children }: { children?: ReactNode }) => <>{children}</>,
  PageLayout: PageLayoutMock,
  useLoadingScope: () => device.waiting,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui/file-manager', () => ({ FileManager: () => null }));
vi.mock('@flamingo-stack/openframe-frontend-core/chat-protocol', () => ({
  OPENFRAME_RECORD_KIND: { DEVICE: 'DEVICE' },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  getDeviceName: (d?: { hostname?: string } | null) => d?.hostname ?? '',
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('id=machine-1') }));
vi.mock('@/app/(app)/devices/hooks/use-device-details', () => ({ useDeviceDetails: () => device.state }));
vi.mock('@/app/(app)/devices/utils/device-action-utils', () => ({
  getToolConnection: (connections: { toolType: string }[] | undefined, type: string) =>
    connections?.find(connection => connection.toolType === type),
}));
vi.mock('@/app/(app)/devices/hooks/use-mesh-file-manager', () => ({
  useMeshFileManager: ({ meshcentralAgentId }: { meshcentralAgentId: string }) => {
    device.agents.push(meshcentralAgentId);
    return {
      files: [],
      currentPath: '',
      selectedFiles: [],
      connectionState: 'connecting',
      loading: false,
      isSearching: false,
      isSearchActive: () => false,
      uploadProgress: null,
      downloadProgress: null,
      clipboard: null,
    };
  },
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// The page of a device out of a limited person's reach (RBAC customer scope): its own parts are not under test here.
vi.mock('@/app/(app)/devices/components/device-missing-page', () => ({
  DeviceMissingPage: ({ title }: { title: string }) => <p>{`${title}: device not found`}</p>,
}));
vi.mock('./components/delete-confirmation-modal', () => ({ DeleteConfirmationModal: () => null }));
vi.mock('./components/file-transfer-status', () => ({ FileTransferStatus: () => null }));
vi.mock('./components/new-folder-modal', () => ({ NewFolderModal: () => null }));
vi.mock('./components/rename-item-modal', () => ({ RenameItemModal: () => null }));

import FileManagerPage from './page';

const LIVE = { toolType: 'MESHCENTRAL', agentToolId: 'node//agent-1', status: 'CONNECTED' };
const CUSTOMER = { organizationId: 'org-1', organization: 'Acme' };
const LEVELS = [
  { label: 'Acme', href: routes.customers.details('org-1') },
  { label: 'flamingo-mac', href: routes.devices.details('machine-1') },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  device.state = { deviceDetails: null, isLoading: false, error: null };
  device.waiting = false;
  device.agents = [];
  historyOf('/customers/details/?id=org-1', '/devices/details/?id=machine-1', routes.devices.fileManager('machine-1'));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  noHistory();
});

function render() {
  act(() =>
    root.render(
      <InColumn>
        <FileManagerPage />
      </InColumn>,
    ),
  );
}

it("a device out of a limited person's reach is not there, and nothing connects to it (CU-17tkuw6b742)", () => {
  device.state = { deviceDetails: null, isLoading: false, error: 'Access denied', missing: true };
  render();
  expect(container.textContent).toBe('File Manager: device not found');
});

describe('FileManagerPage header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the file manager: the customer and the device above File Manager', () => {
    device.state.deviceDetails = { nickname: null, hostname: 'flamingo-mac', ...CUSTOMER, toolConnections: [LIVE] };
    render();
    expect(readCrumbs(container)).toEqual({ title: 'File Manager', titleLoading: false, parents: LEVELS });
  });

  it('the device alone, read or not, when it was opened from the Devices list', () => {
    historyOf('/devices/', '/devices/details/?id=machine-1', routes.devices.fileManager('machine-1'));
    device.state.deviceDetails = { nickname: null, hostname: 'flamingo-mac', ...CUSTOMER, toolConnections: [LIVE] };
    render();
    expect(readCrumbs(container)?.parents).toEqual(LEVELS.slice(1));
    device.state = { deviceDetails: null, isLoading: true, error: null };
    render();
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.devices.details('machine-1'), loading: true },
    ]);
  });

  it('the customer and the device are bars while the device is read', () => {
    device.state.isLoading = true;
    render();
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.customers.list(), loading: true },
      { label: '', href: routes.devices.details('machine-1'), loading: true },
    ]);
  });

  it("the page's own state for a device it cannot reach keeps the trail", () => {
    device.state.deviceDetails = { nickname: null, hostname: 'flamingo-mac', ...CUSTOMER, toolConnections: [] };
    render();
    expect(readCrumbs(container)).toEqual({ title: 'File Manager', titleLoading: false, parents: LEVELS });
  });

  it('a device that could not be read is left out', () => {
    device.state.error = 'Device not found';
    render();
    expect(readCrumbs(container)).toEqual({ title: 'File Manager', titleLoading: false, parents: [] });
  });
});

describe('FileManagerPage before it is known who may open it (RBAC, CU-17tkuw6b73x)', () => {
  it('connects to no agent in a loading scope, the device already read, and connects after it', () => {
    device.state.deviceDetails = { nickname: null, hostname: 'flamingo-mac', ...CUSTOMER, toolConnections: [LIVE] };
    device.waiting = true;
    render();
    expect(device.agents.length).toBeGreaterThan(0);
    expect(new Set(device.agents)).toEqual(new Set(['']));

    device.waiting = false;
    render();
    expect(device.agents.at(-1)).toBe('node//agent-1');
  });
});
