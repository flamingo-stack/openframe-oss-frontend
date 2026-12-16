/**
 * Edit Devices when the devices could not be read (CU-17tkuw6fp1x): the failure is the picker's, not the page's. The
 * header and the schedule stay, the error stands where the lists were, and Try Again brings the lists back with the
 * search the user typed.
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { useRetryKey as useRetryKeyReal } from '@/app/components/shared/content-error-boundary';

const relay = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  /** Thrown by the read instead of answering: a request that failed. */
  error: null as Error | null,
  /** The `fetchKey` of every read, in order: a retry must re-issue the request with a new one. */
  fetchKeys: [] as unknown[],
}));

/** Where each Back goes when nothing is behind it, in render order. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

/** The specific half's lists: throw while `failing`, as a failed Relay read does; record the search they were drawn with. */
const lists = vi.hoisted(() => ({
  failing: false,
  drawn: [] as string[],
  retryKeys: [] as number[],
  searchHandlers: [] as ((value: string) => void)[],
}));

function SchedulePickerListsMock({
  search,
  onSearchChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
}) {
  lists.searchHandlers.push(onSearchChange);
  lists.retryKeys.push(useRetryKeyReal());
  if (lists.failing) throw new Error('Relay fetch failed: 500');
  lists.drawn.push(search);
  return null;
}

type Back = { label?: string; onClick: () => void } | undefined;

// Hand their Back and title to the column's header, as the real ones' `TitleBlock` does. Declarations, not imported in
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
  Tag: () => null,
  TitleBlock: TitleBlockMock,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingSuspense: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The real `PageLayout` and `LoadError` draw the failed page; the features barrel reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  LoadingScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
  TabNavigation: () => null,
  useLoadingScope: () => false,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useDebounce: (value: unknown) => value,
  useToast: () => ({ toast: () => {} }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams({ id: 'sch-1' }),
}));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: (_query: unknown, _variables: unknown, options?: { fetchKey?: unknown }) => {
    relay.fetchKeys.push(options?.fetchKey);
    if (relay.error) throw relay.error;
    return relay.data;
  },
  usePaginationFragment: () => ({ data: {}, loadNext: () => {}, hasNext: false, isLoadingNext: false }),
}));
vi.mock('@/app/components/shared', async () => ({
  // The real boundary: the route's failed reads land in it.
  ContentErrorBoundary: (await import('@/app/components/shared/content-error-boundary')).ContentErrorBoundary,
  NO_ITEMS: [],
  noop: () => {},
  // The real key: the boundary bumps it on Try Again.
  useRetryKey: (await import('@/app/components/shared/content-error-boundary')).useRetryKey,
}));
vi.mock('@/app/components/shared/info-cell', () => ({ InfoCell: () => null }));
vi.mock('@/app/components/shared/device-selector/device-picker', () => ({
  DEVICE_PICKER_TABLE_KEY: { schedule: 'schedule', scheduleCriteria: 'schedule-criteria' },
  DevicePicker: () => null,
}));
vi.mock('@/app/components/shared/device-selector/picker-narrowing', () => ({ DEVICE_PICKER_PAGE_SIZE: 50 }));
vi.mock('@/app/hooks/use-deferred-query', () => ({
  useDeferredQuery: (deferredFilters: unknown, deferredSearch: string) => ({ deferredFilters, deferredSearch }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  safeBackOrReplace: () => {},
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('../../../mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => {} }));
vi.mock('../../shared/components/executions-table', () => ({
  EXECUTIONS_PAGE_SIZE: 20,
  ExecutionsTable: () => null,
  ExecutionsTabShell: () => null,
  narrowExecutions: () => [],
  toUiExecution: () => null,
  useExecutionFacetOptions: () => ({}),
}));
vi.mock('../../shared/components/initiator-identity', () => ({
  InitiatorIdentity: () => null,
  toInitiator: () => null,
}));
vi.mock('../hooks/use-schedule-archive', () => ({
  useScheduleArchive: () => ({ isArchived: false, isArchiving: false, isPending: false, toggleArchive: () => {} }),
}));
vi.mock('../hooks/use-schedule-device-assignment', () => ({
  useScheduleDeviceAssignment: () => ({
    busy: false,
    isSavingCriteria: false,
    addDevice: () => {},
    removeDevice: () => {},
    addAllDevices: () => {},
    removeAllDevices: () => {},
    saveCriteria: () => {},
    refreshLists: () => {},
  }),
}));
vi.mock('../hooks/use-schedule-selection-mode', () => ({
  useScheduleSelectionMode: () => ({ saveSpecificMode: () => {}, isSavingMode: false }),
}));
vi.mock('./archive-schedule-modal', () => ({ ArchiveScheduleModal: () => null }));
vi.mock('./schedule-criteria-fields', () => ({ ScheduleCriteriaFields: () => null }));
vi.mock('./schedule-criteria-picker', () => ({ ScheduleCriteriaPicker: () => null }));
vi.mock('./schedule-detail-tabs', () => ({
  SCHEDULE_DEFAULT_TAB: 'scripts',
  SCHEDULE_DETAIL_TABS: [],
  scheduleDetailTabs: () => [],
  scheduleTabBody: () => () => null,
}));
vi.mock('./schedule-info-bar', () => ({
  DIVIDED_CELL_CLASS: '',
  INFO_BAR_FRAME_CLASS: '',
  infoBarCell: () => '',
  ScheduleInfoBarFromData: () => null,
}));
vi.mock('./schedule-picker-lists', () => ({ SchedulePickerLists: SchedulePickerListsMock }));

import ScheduleDevicesPage from '../../schedules/devices/page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  relay.data = {
    scriptSchedule: { id: 'sch-1', name: 'Nightly cleanup', selectionMode: 'SPECIFIC', deviceCriteria: null },
  };
  relay.error = null;
  relay.fetchKeys = [];
  safeBack.fallbacks = [];
  lists.failing = false;
  lists.drawn = [];
  lists.retryKeys = [];
  lists.searchHandlers = [];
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

function tryAgain(page: HTMLElement): HTMLButtonElement {
  const button = [...page.querySelectorAll('button')].find(b => b.textContent?.includes('Try Again'));
  if (!button) throw new Error('no Try Again button');
  return button;
}

describe('Edit Devices when the devices could not be read (CU-17tkuw6fp1x)', () => {
  it('a failed search: the error in place of the lists, the page and its header stay', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ScheduleDevicesPage />);
    expect(lists.drawn.at(-1)).toBe('');

    lists.failing = true;
    act(() => lists.searchHandlers.at(-1)?.('QA'));

    expect(container.textContent).toContain("Couldn't load devices.");
    expect(container.textContent).not.toContain("Couldn't load this schedule.");
    expect(readCrumbs(container)).toEqual({ title: 'Schedule Devices', titleLoading: false, parents: [] });
  });

  it('Try Again: the lists come back with the typed search, read again under a new key', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ScheduleDevicesPage />);
    lists.failing = true;
    act(() => lists.searchHandlers.at(-1)?.('QA'));
    const keysBefore = new Set(lists.retryKeys);

    lists.failing = false;
    act(() => tryAgain(container).click());

    expect(container.textContent).not.toContain("Couldn't load devices.");
    expect(lists.drawn.at(-1)).toBe('QA');
    expect(keysBefore.has(lists.retryKeys.at(-1) ?? -1)).toBe(false);
  });
});
