/**
 * Disconnect / Delete a tenant connection, its header breadcrumbs (CU-17tkuw6dnq7): the tenant's page above it, named
 * as that page titles itself (the connection's name); a bar while the connection is read.
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const relay = vi.hoisted(() => ({ data: {} as Record<string, unknown>, loadingScope: false }));
// Where each Back the page draws falls back to when nothing is behind it.
const backs = vi.hoisted(() => [] as string[]);

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does. A declaration, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({
  children,
  title,
  loading,
  backButton,
}: {
  children?: ReactNode;
  title?: string;
  loading?: boolean;
  backButton?: Back;
}) {
  useHandColumnBack(backButton, { title, loading });
  return <div>{children}</div>;
}

vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingSuspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The lib's navigation module reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  Button: () => null,
  InfoSection: () => null,
  NotFoundError: () => null,
  PageLayout: PageLayoutMock,
  useLoadingScope: () => relay.loadingScope,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock('react-relay', () => ({ graphql: () => ({}), useLazyLoadQuery: () => relay.data }));
vi.mock('@/app/components/shared', () => ({ useRetryKey: () => 0, useTitleSkeletonLines: () => undefined }));
vi.mock('@/app/components/shared/loading-paragraph', () => ({ LoadingParagraph: () => null }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCopyToClipboard: () => ({ copy: () => {} }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    backs.push(fallback);
    return () => {};
  },
}));
vi.mock('../tenant-detail/tenant-integration-section', () => ({ wrapping: (text: string) => ({ text }) }));
vi.mock('./use-end-connection', () => ({ useEndConnection: () => ({ submit: () => {}, isSubmitting: false }) }));

import { EndConnectionView } from './end-connection-view';

const CONNECTION = {
  id: 'conn-1',
  name: 'Contoso',
  provider: 'MICROSOFT_365',
  impact: { users: 3, groups: 1, licenseAssignments: 2, cloudOnlyDevices: 0, agentDeviceLinks: 1 },
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  relay.data = { directoryConnection: CONNECTION };
  relay.loadingScope = false;
  backs.length = 0;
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

describe('End tenant connection header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it("the tenant's page, by its name, above Disconnect", () => {
    render(<EndConnectionView id="conn-1" mode="disconnect" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Disconnect Contoso',
      titleLoading: false,
      parents: [{ label: 'Contoso', href: routes.cloudTenantManagement.details('conn-1') }],
    });
  });

  it('a bar while the connection is read', () => {
    relay.loadingScope = true;
    render(<EndConnectionView id="conn-1" mode="delete" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Delete',
      titleLoading: true,
      parents: [{ label: '', href: routes.cloudTenantManagement.details('conn-1'), loading: true }],
    });
  });
});

describe('End tenant connection, tenant not found (CU-17tkuw6f5md)', () => {
  it.each([
    ['disconnect', 'Disconnect Tenant'],
    ['delete', 'Delete Connection'],
  ] as const)(
    "%s: the card under the page's title and a Back to the list, so the section stays a link",
    (mode, title) => {
      relay.data = { directoryConnection: null };
      render(<EndConnectionView id="999999" mode={mode} />);
      expect(readCrumbs(container)).toEqual({ title, titleLoading: false, parents: [] });
      expect(backs).toContain(routes.cloudTenantManagement.list);
    },
  );
});
