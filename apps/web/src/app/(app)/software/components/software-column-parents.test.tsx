/**
 * The header breadcrumbs of the pages under a software title (CU-17tkuw6dnq7): Auto-update and Adopt sit under the
 * title's page, named as that page titles itself (the title's name); a bar while the title is read. A title that is not
 * there leaves that level out and keeps the page's own crumb after the section, with Back to the list
 * (CU-17tkuw6egnj); Update <software> too.
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { softwareAutoUpdateForm_policy$key } from '@/__generated__/softwareAutoUpdateForm_policy.graphql';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const relay = vi.hoisted(() => ({ data: {} as Record<string, unknown>, loadingScope: false }));
/** Where each Back the page drew goes when nothing is behind it, in render order. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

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

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  NotFoundError: ({ message }: { message: string }) => <p>{message}</p>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingSuspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The real features barrel reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  Button: () => null,
  CheckboxBlock: () => null,
  PageLayout: PageLayoutMock,
  useLoadingScope: () => relay.loadingScope,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  SoftwareUpdatePolicyFields: () => null,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  useLazyLoadQuery: () => relay.data,
  useMutation: () => [() => {}, false],
}));
vi.mock('@/app/components/shared', async () => ({
  ContentErrorBoundary: (await import('@/app/components/shared/content-error-boundary')).ContentErrorBoundary,
  EmptyState: () => null,
  noop: () => {},
  useRetryKey: () => 0,
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => 'on' }));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('./action-form/bundle-device-picker', () => ({ BundleDevicePicker: () => null }));
vi.mock('./action-form/use-draft-bundle', () => ({
  useDraftBundle: () => ({
    bundleId: null,
    deviceCount: 0,
    createError: null,
    retryCreate: () => {},
    markSubmitted: () => {},
  }),
}));
vi.mock('./auto-update/use-seeded-bundle', () => ({ useSeededBundle: () => 'seeded' }));
vi.mock('./adopt/adopt-device-picker', () => ({ AdoptDevicePicker: () => null, adoptDeviceKey: () => '' }));
vi.mock('./adopt/adopt-package-row', () => ({ AdoptPackageRow: () => null }));
vi.mock('./adopt/use-adopt-software', () => ({ useAdoptSoftware: () => ({ adopt: () => {}, isAdopting: false }) }));

import { SoftwareTitleUpdateView } from './action-form/software-title-update-view';
import { SoftwareAdoptView } from './adopt/software-adopt-view';
import { SoftwareAutoUpdateForm } from './auto-update/software-auto-update-form';
import { SoftwareAutoUpdateView } from './auto-update/software-auto-update-view';

const POLICY = { enabled: false, machineIds: [], settings: null } as unknown as softwareAutoUpdateForm_policy$key;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  relay.data = { software: { id: 'sw-1', name: 'Google Chrome', adoptionPackage: { __typename: 'WingetPackage' } } };
  relay.loadingScope = false;
  safeBack.fallbacks = [];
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

describe('Software Auto-update header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it("the title's page, by its name, above the settings", () => {
    render(<SoftwareAutoUpdateForm softwareId="sw-1" title={{ name: 'Google Chrome', policy: POLICY }} os={null} />);
    expect(readCrumbs(container)).toEqual({
      title: 'Google Chrome Auto-update',
      titleLoading: false,
      parents: [{ label: 'Google Chrome', href: routes.software.details('sw-1') }],
    });
  });

  it('a bar while the title is read', () => {
    render(<SoftwareAutoUpdateForm softwareId="sw-1" title={null} os={null} loading />);
    expect(readCrumbs(container)).toEqual({
      title: 'Auto-update',
      titleLoading: true,
      parents: [{ label: '', href: routes.software.details('sw-1'), loading: true }],
    });
  });

  it('a title that is not there: "Auto-update" after the section, no level, Back to the list (CU-17tkuw6egnj)', () => {
    relay.data = { software: null, softwareAutoUpdatePolicy: null };
    render(<SoftwareAutoUpdateView softwareId="99999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Auto-update', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Software not found');
    expect(safeBack.fallbacks.at(-1)).toBe(routes.software.list);
  });

  it("the title's bar goes once the title turns out not to be there (CU-17tkuw6egnj)", () => {
    relay.loadingScope = true;
    render(<SoftwareAutoUpdateView softwareId="99999999" />);
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.software.details('99999999'), loading: true },
    ]);

    relay.loadingScope = false;
    relay.data = { software: null, softwareAutoUpdatePolicy: null };
    render(<SoftwareAutoUpdateView softwareId="99999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Auto-update', titleLoading: false, parents: [] });
  });
});

describe('Adopt software header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it("the title's page, by its name, above Adopt", () => {
    render(<SoftwareAdoptView softwareId="sw-1" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Adopt Google Chrome',
      titleLoading: false,
      parents: [{ label: 'Google Chrome', href: routes.software.details('sw-1', { tab: 'devices' }) }],
    });
  });

  it('a bar while the title is read', () => {
    relay.loadingScope = true;
    render(<SoftwareAdoptView softwareId="sw-1" />);
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.software.details('sw-1', { tab: 'devices' }), loading: true },
    ]);
  });

  it('a title that is not there: "Adopt Software" after the section, no level, Back to the list (CU-17tkuw6egnj)', () => {
    relay.data = { software: null };
    render(<SoftwareAdoptView softwareId="99999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Adopt Software', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Software not found');
    expect(safeBack.fallbacks.at(-1)).toBe(routes.software.list);
  });

  it("the title's bar goes once the title turns out not to be there (CU-17tkuw6egnj)", () => {
    relay.loadingScope = true;
    render(<SoftwareAdoptView softwareId="99999999" />);
    expect(readCrumbs(container)?.parents).toEqual([
      { label: '', href: routes.software.details('99999999', { tab: 'devices' }), loading: true },
    ]);

    relay.loadingScope = false;
    relay.data = { software: null };
    render(<SoftwareAdoptView softwareId="99999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Adopt Software', titleLoading: false, parents: [] });
  });
});

describe('Update <software> header breadcrumbs (CU-17tkuw6egnj)', () => {
  it('a title that is not there: "Update Software" after the section, Back to the list', () => {
    relay.data = { software: null };
    render(<SoftwareTitleUpdateView softwareId="99999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Update Software', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Software not found');
    expect(safeBack.fallbacks.at(-1)).toBe(routes.software.list);
  });
});
