import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WindowsProfiles } from './profiles-list';

const state = vi.hoisted(() => ({ profiles: vi.fn(), push: vi.fn() }));
const customers = [{ value: 'customer-a1', label: 'Alpha' }];

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: state.push, replace: vi.fn() }),
  usePathname: () => '/monitoring',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/app/hooks/use-auto-refresh', () => ({
  useAutoRefresh: () => ({ control: undefined, intervalMs: null, queryInterval: false }),
}));
vi.mock('@/lib/app-mode', () => ({ isSaasTenantMode: () => true }));
vi.mock('@/app/(app)/mingo/hooks/use-generate-with-ai-action', () => ({ useGenerateWithAiAction: () => undefined }));
vi.mock('@/app/components/shared', () => ({ SectionLoadError: () => null }));
vi.mock('@/app/hooks/use-table-layout', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTableGridGate: () => 'off',
}));
vi.mock('./use-profiles', () => ({
  useProfilesPage: state.profiles,
  useProfileCustomers: () => ({ data: customers }),
}));

describe('Windows profiles cold dashboard load', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    window.history.replaceState(null, '', '/monitoring?tab=profiles');
    state.profiles.mockReset();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('renders the live table while the first profile query has not returned', () => {
    state.profiles.mockReturnValue({ data: undefined, isPending: true, isError: false });

    act(() => root.render(<WindowsProfiles />));

    expect(container.textContent).toContain('Configuration Profiles');
    expect(container.textContent).toContain('Customers');
  });

  it('renders the stored customer, status and incident rule after the query returns', () => {
    state.profiles.mockReturnValue({
      data: {
        organizationIds: ['customer-a1'],
        filteredCount: 1,
        pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: 'first', endCursor: 'first' },
        rows: [
          {
            id: 'profile-a1',
            name: 'Test clipboard profile',
            platform: 'WINDOWS',
            organizationIds: ['customer-a1'],
            verified: 1,
            failed: 0,
            verifying: 0,
            pending: 0,
            createdAt: '2026-12-08T10:00:00Z',
            incidentRule: { createIncident: true, createTicket: false, severity: 'MEDIUM' },
          },
        ],
      },
      isPending: false,
      isError: false,
    });

    act(() => root.render(<WindowsProfiles />));

    expect(container.textContent).toContain('Alpha');
    expect(container.textContent).toContain('1/1 verified');
    expect(container.textContent).toContain('Medium');
    expect(container.textContent).not.toContain('Failed');
  });

  it('passes search, customer and status filters and the server cursor to the profile query', () => {
    window.history.replaceState(
      null,
      '',
      '/monitoring?tab=profiles&search=USB&profilesCustomers=customer-a1&profilesStatuses=FAILED' +
        '&profileConnectionCursor=opaque&profileConnectionPage=3&profileConnectionDir=before',
    );
    state.profiles.mockReturnValue({ data: undefined, isPending: true, isError: false });

    act(() => root.render(<WindowsProfiles />));

    expect(state.profiles).toHaveBeenLastCalledWith(
      {
        search: 'USB',
        filter: { organizationIds: ['customer-a1'], statuses: ['FAILED'] },
        first: null,
        after: null,
        last: 20,
        before: 'opaque',
      },
      false,
    );
  });

  it('starts on the first server page for a legacy numeric cursor and trims pasted search text', () => {
    window.history.replaceState(
      null,
      '',
      '/monitoring?tab=profiles&search=%C2%A0USB%EF%BB%BF&profilesCursor=10000&profilesPage=501',
    );
    state.profiles.mockReturnValue({ data: undefined, isPending: true, isError: false });

    act(() => root.render(<WindowsProfiles />));

    expect(state.profiles).toHaveBeenLastCalledWith(
      {
        search: 'USB',
        filter: { organizationIds: [], statuses: [] },
        first: 20,
        after: null,
        last: null,
        before: null,
      },
      false,
    );
  });
});
