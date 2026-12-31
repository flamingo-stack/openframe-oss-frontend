/**
 * The header breadcrumbs of a schedule's pages when the record failed to load (CU-17tkuw6egnj): the page keeps a title
 * after the section (its own, or "Schedule" for the page its record names), so the section stays a link back.
 */

import {
  type PageBreadcrumbParent,
  useHandPageTrail,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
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
}));

// Hand their title and levels to the column's header, as the real ones' `TitleBlock` does. Declarations, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({
  children,
  title,
  breadcrumbs,
}: {
  children?: ReactNode;
  title?: string;
  breadcrumbs?: readonly PageBreadcrumbParent[];
}) {
  useHandPageTrail(breadcrumbs, { title });
  return <div>{children}</div>;
}

function TitleBlockMock({
  title,
  loading,
  breadcrumbs,
}: {
  title?: string;
  loading?: boolean;
  breadcrumbs?: readonly PageBreadcrumbParent[];
}) {
  useHandPageTrail(breadcrumbs, { title, loading });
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
// Which tabs the strip has is not what this is about: the trigger never lands.
vi.mock('@/app/hooks/use-non-suspending-query', () => ({ useNonSuspendingQuery: () => ({ data: {} }) }));
vi.mock('@/app/components/shared', async () => ({
  // The real boundary: the route's failed reads land in it.
  ContentErrorBoundary: (await import('@/app/components/shared/content-error-boundary')).ContentErrorBoundary,
  NO_ITEMS: [],
  noop: () => {},
  RecordLoadError: (await import('@/app/components/shared/record-load-error')).RecordLoadError,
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
const archive = vi.hoisted(() => ({ isArchived: false }));
vi.mock('../hooks/use-schedule-archive', () => ({
  useScheduleArchive: () => ({
    isArchived: archive.isArchived,
    isArchiving: false,
    isPending: false,
    toggleArchive: () => {},
  }),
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
vi.mock('./schedule-picker-lists', () => ({ SchedulePickerLists: () => null }));

import ScheduleDetailsPage from '../../schedules/details/page';
import ScheduleDevicesPage from '../../schedules/devices/page';
import ScheduleRunDetailsPage from '../../schedules/run/page';
import { ScheduleDetailsView } from './schedule-details-view';
import { ScheduleDevicesView } from './schedule-devices-view';
import { ScheduleRunDetailsView } from './schedule-run-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  relay.data = {};
  relay.error = null;
  relay.fetchKeys = [];
  archive.isArchived = false;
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

describe('Schedule details header breadcrumbs (CU-17tkuw6egnj)', () => {
  it('an archived schedule sits under the archived list', () => {
    archive.isArchived = true;
    relay.data = { scriptSchedule: { id: 'sch-1', name: 'Nightly cleanup', description: null } };
    render(<ScheduleDetailsView scheduleId="sch-1" />);
    expect(readCrumbs(container)?.parents).toEqual([
      expect.objectContaining({ label: 'Archived Schedules', href: '/scripts/schedules/archived' }),
    ]);
  });

  it('the schedule, by its name', () => {
    relay.data = { scriptSchedule: { id: 'sch-1', name: 'Nightly cleanup', description: null } };
    render(<ScheduleDetailsView scheduleId="sch-1" />);
    expect(readCrumbs(container)).toEqual({ title: 'Nightly cleanup', titleLoading: false, parents: [] });
  });

  it('a schedule that is not there: "Schedule" after the section', () => {
    relay.data = { scriptSchedule: null };
    render(<ScheduleDetailsView scheduleId="sch-1" />);
    expect(readCrumbs(container)).toEqual({ title: 'Schedule', titleLoading: false, parents: [] });
  });

  it('a schedule that could not be read: the same, with the list as the way out', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    render(<ScheduleDetailsPage />);
    expect(readCrumbs(container)).toEqual({ title: 'Schedule', titleLoading: false, parents: [] });
  });
});

describe('Schedule Devices header breadcrumbs (CU-17tkuw6egnj)', () => {
  it('sits under its schedule, by name, with a link to it (CU-17tkuw6hyv9)', () => {
    relay.data = { scriptSchedule: { id: 'sch-1', name: 'Nightly cleanup', supportedPlatforms: [] } };
    render(<ScheduleDevicesView scheduleId="sch-1" />);
    expect(readCrumbs(container)?.parents).toEqual([
      expect.objectContaining({ label: 'Nightly cleanup', href: '/scripts/schedules/details?id=sch-1' }),
    ]);
  });

  it('a schedule that is not there: "Schedule Devices" after the section, the list as the way out', () => {
    relay.data = { scriptSchedule: null };
    render(<ScheduleDevicesView scheduleId="sch-1" />);
    expect(readCrumbs(container)).toEqual({ title: 'Schedule Devices', titleLoading: false, parents: [] });
  });

  it('a schedule that could not be read (an id that names none throws): the same, not the app-wide error page (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: Resource Not Found');
    render(<ScheduleDevicesPage />);
    expect(readCrumbs(container)).toEqual({ title: 'Schedule Devices', titleLoading: false, parents: [] });
    expect(container.textContent).toContain("Couldn't load this schedule.");
  });

  it('Try Again reads the schedule again with a new fetch key (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    render(<ScheduleDevicesPage />);
    const failedKey = relay.fetchKeys.at(-1);
    relay.error = null;
    relay.data = { scriptSchedule: null };
    act(() => tryAgain(container).click());
    expect(relay.fetchKeys.at(-1)).not.toBe(failedKey);
    expect(container.textContent).not.toContain("Couldn't load this schedule.");
  });
});

describe('Schedule run details header breadcrumbs (CU-17tkuw6egnj)', () => {
  it("a run that is not there keeps the page's title after the section, the list as the way out", () => {
    relay.data = { node: null };
    render(<ScheduleRunDetailsView runId="run-1" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Script Schedule Execution Details',
      titleLoading: false,
      parents: [],
    });
  });

  it('a run that could not be read: the same, not the app-wide error page (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: Resource Not Found');
    render(<ScheduleRunDetailsPage />);
    expect(readCrumbs(container)).toEqual({
      title: 'Script Schedule Execution Details',
      titleLoading: false,
      parents: [],
    });
    expect(container.textContent).toContain("Couldn't load this schedule run.");
  });

  it('Try Again reads the run again with a new fetch key (CU-17tkuw6f5mc)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    relay.error = new Error('Relay fetch failed: 500');
    render(<ScheduleRunDetailsPage />);
    const failedKey = relay.fetchKeys.at(-1);
    relay.error = null;
    relay.data = { node: null };
    act(() => tryAgain(container).click());
    expect(relay.fetchKeys.at(-1)).not.toBe(failedKey);
    expect(container.textContent).not.toContain("Couldn't load this schedule run.");
  });
});
