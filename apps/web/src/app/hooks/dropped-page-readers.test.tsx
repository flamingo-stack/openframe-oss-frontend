/**
 * What a page, a tab, a modal or a field of the app reads beside its lists, each left while its read was still out and
 * mounted again after the store dropped the answer (CU-17tkuw6h97f, the same failure as the lists' in
 * `dropped-page-lists.test.tsx`), and each with that read failing: the failure stays in its place, with a Retry that
 * sends the read again. Over the real readers; `dropped-page.fixtures.tsx` says how the answer is lost.
 */

import { act, Component, type ReactElement, type ReactNode, startTransition, useEffect, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The router, as far as a page moves its own URL: a `replace` or a `push` lands at once, and its readers hear of it. */
const env = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const go = (url: string) => {
    window.history.replaceState(null, '', url);
    for (const listener of listeners) listener();
  };
  return {
    go,
    router: { push: go, replace: go, back: () => undefined, prefetch: () => undefined },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  return {
    useRouter: () => env.router,
    usePathname: () => useSyncExternalStore(env.subscribe, () => window.location.pathname),
    useSearchParams: () => {
      const search = useSyncExternalStore(env.subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
    useParams: () => ({}),
    notFound: () => {
      throw new Error('not found');
    },
  };
});
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('./relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/hooks/use-feature-flag', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeatureFlagGate: () => 'on',
  useFeatureFlag: () => true,
}));
// Who may see and change these is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The auto-refresh waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// Incidents and Windows configuration profiles exist in the SaaS app only.
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));
// The wizard's support form needs the chat runtime of the app's root.
vi.mock('@/app/components/shared/contact-support-modal', () => ({ ContactSupportModal: () => null }));

import type { Variables } from 'relay-runtime';
import TenantDetailsPage from '@/app/(app)/cloud-tenant-management/details/page';
import CustomerGroupPage from '@/app/(app)/customers/group/page';
import { RunScriptModal } from '@/app/(app)/devices/components/run-script/run-script-modal';
import { DeviceLogsList } from '@/app/(app)/devices/components/tabs/device-logs/device-logs-list';
import { DirectoryTab } from '@/app/(app)/devices/components/tabs/directory-tab';
import { DirectoryUsersTab } from '@/app/(app)/devices/components/tabs/directory-users-tab';
import type { Device } from '@/app/(app)/devices/types/device.types';
import IncidentDetailsPage from '@/app/(app)/incidents/details/page';
import { INSIGHT_GROUP_TYPENAME } from '@/app/(app)/incidents/groups/insight-group-route';
import { FolderPicker } from '@/app/(app)/knowledge-base/components/shared/folder-picker';
import { KnowledgeBaseTagsFilterModal } from '@/app/(app)/knowledge-base/components/shared/knowledge-base-tags-filter-modal';
import { KnowledgeBaseTagsRow } from '@/app/(app)/knowledge-base/components/shared/knowledge-base-tags-row';
import ArticleDetailsPage from '@/app/(app)/knowledge-base/details/page';
import { MdmProfileItems } from '@/app/(app)/mingo/context/mdm-profile-items';
import { TagPicker } from '@/app/(app)/monitoring/checks/components/tag-picker';
import { InitialSetupCard } from '@/app/(app)/onboarding/components/initial-setup-card';
import { EditSchedulePage } from '@/app/(app)/scripts/schedule/components/edit-schedule-page';
import ScheduleDetailsPage from '@/app/(app)/scripts/schedules/details/page';
import ScheduleDevicesPage from '@/app/(app)/scripts/schedules/devices/page';
import { EditScriptPage } from '@/app/(app)/scripts/script/components/edit-script-page';
import { ScriptsTagFilter } from '@/app/(app)/scripts/script/components/scripts-tag-filter';
import { HeldEmailsNotice } from '@/app/(app)/settings/email-to-ticket/components/held/held-emails-notice';
import MailboxDetailsPage from '@/app/(app)/settings/email-to-ticket/details/page';
import { SetupWizard } from '@/app/(app)/setup/components/setup-wizard';
import { SoftwareAdoptView } from '@/app/(app)/software/components/adopt/software-adopt-view';
import { SoftwareAutoUpdateView } from '@/app/(app)/software/components/auto-update/software-auto-update-view';
import { AutoUpdateOffSection } from '@/app/(app)/software/components/os-updates/device/auto-update-off-section';
import { DeviceOsUpdates } from '@/app/(app)/software/components/os-updates/device/device-os-updates';
import SoftwareOsSettingsPage from '@/app/(app)/software/os/settings/page';
import { SUGGESTIONS_LAYOUT } from '@/app/(app)/users/components/link-accounts/join-candidates-columns';
import { JoinCandidates } from '@/app/(app)/users/components/link-accounts/join-candidates-table';
import { JoinProfilesModal } from '@/app/(app)/users/components/link-accounts/join-profiles-modal';
import { PossibleDuplicatesBanner } from '@/app/(app)/users/components/possible-duplicates/possible-duplicates-banner';
import { PossibleDuplicatesView } from '@/app/(app)/users/components/possible-duplicates/possible-duplicates-view';
import UserDetailsPage from '@/app/(app)/users/details/page';
import { ContentErrorBoundary } from '@/app/components/shared';
import { DeviceListPicker } from '@/app/components/shared/device-selector/device-list-picker';
import { DEVICE_PICKER_TABLE_KEY } from '@/app/components/shared/device-selector/device-picker';
import { noop } from '@/app/components/shared/no-next-page';
import { EntityTagPicker } from '@/app/components/shared/tags/entity-tag-picker';
import { TagsEditor } from '@/app/components/shared/tags/tags-editor';
import { DeviceLogLevel, KnowledgeBaseItemType, OrgUserStatus, TagEntityType } from '@/generated/schema-enums';
import { toGlobalId } from '@/lib/relay-id';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { droppedPageHarness, messages } from './dropped-page.fixtures';
import { loadArtifacts } from './relay-artifacts.fixtures';
import { stubLayoutApis } from './use-table-layout.fixtures';

/** The route's error page: what a failure nobody closer caught replaces the page with. */
class RouteErrorPage extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? 'the route error page' : this.props.children;
  }
}

const DEVICE = { id: 'machine-1', machineId: 'machine-1', hostname: 'DESKTOP-1' } as Device;
const OS_TARGET = { machineId: 'machine-1', organizationId: 'org-1', deviceName: 'DESKTOP-1', noticeSlot: null };

interface ReaderCase {
  /** The reader, as the user knows it. */
  name: string;
  /** The operation it reads. */
  list: string;
  render: () => ReactElement;
  /** What it says when the read fails; null for one that draws nothing then. */
  failure: string | null;
  /** What stays on screen around the failure. */
  keeps?: string;
  /** It says so and offers no Retry: another visit reads it again. */
  noRetry?: boolean;
}

const READERS: ReaderCase[] = [
  // The device page.
  {
    name: 'Run Script, the list of scripts',
    list: 'scriptsRunPickerRelayQuery',
    render: () => <RunScriptModal isOpen onClose={noop} machineId="machine-1" onViewDeviceLogs={noop} />,
    failure: "Couldn't load the scripts.",
    keeps: 'Select Script',
  },
  {
    name: "A device's Directory tab",
    list: 'directoryTabQuery',
    render: () => <DirectoryTab device={DEVICE} />,
    failure: "Couldn't load the directory.",
  },
  {
    name: "A device's Users tab",
    list: 'directoryUsersTabQuery',
    render: () => <DirectoryUsersTab device={DEVICE} />,
    failure: "Couldn't load the users.",
  },
  {
    name: "A device's OS updates",
    list: 'deviceOsUpdatesQuery',
    render: () => <DeviceOsUpdates {...OS_TARGET} />,
    failure: "Couldn't load the device's OS updates.",
  },
  {
    name: 'Auto-Update, off',
    list: 'autoUpdateOffSectionQuery',
    render: () => <AutoUpdateOffSection {...OS_TARGET} productType="CLIENT" onChanged={noop} />,
    failure: "Couldn't load the auto-update policies.",
    keeps: 'Auto-Update',
  },
  // Scripts.
  {
    name: "A script's edit page",
    list: 'scriptDetailRelayQuery',
    render: () => <EditScriptPage scriptId="script-1" />,
    failure: "Couldn't load",
    keeps: 'Edit Script',
  },
  {
    name: "A schedule's edit page",
    list: 'scriptScheduleDetailRelayQuery',
    render: () => <EditSchedulePage scheduleId="schedule-1" />,
    failure: "Couldn't load",
    keeps: 'Edit Script Schedule',
  },
  // Pickers and settings.
  {
    name: 'The folder picker',
    list: 'folderPickerQuery',
    render: () => <FolderPicker value={undefined} onSelect={noop} />,
    failure: "Couldn't load the folders.",
  },
  {
    name: 'The tag filter of the knowledge base',
    list: 'useKnowledgeBaseTagsQuery',
    render: () => (
      <KnowledgeBaseTagsFilterModal
        isOpen
        onClose={noop}
        parentId={null}
        archived={false}
        selectedIds={[]}
        onApply={noop}
      />
    ),
    failure: "Couldn't load the tags.",
  },
  {
    name: 'The tags of a script or an article',
    list: 'entityTagPickerQuery',
    render: () => <EntityTagPicker entityType={TagEntityType.SCRIPT} selectedIds={[]} onChange={noop} />,
    failure: "Couldn't load tags.",
    keeps: 'Tags',
  },
  {
    name: 'The tags of a new device',
    list: 'tagsEditorQuery',
    render: () => <TagsEditor tags={[{ id: 'tag-1', key: '', values: [] }]} onTagsChange={noop} />,
    failure: "Couldn't load tag suggestions.",
  },
  {
    name: "A check's tag picker",
    list: 'tagPickerQuery',
    render: () => <TagPicker type="TAG" value={null} selectedLabel={null} onChange={noop} />,
    failure: "Couldn't load tags",
    noRetry: true,
  },
  {
    name: "Mingo's picker of configuration profiles",
    list: 'mdmProfileItemsListQuery',
    render: () => <MdmProfileItems query="" selectedKeys={new Set()} onToggle={noop} atLimit={false} />,
    failure: "Couldn't load the configuration profiles.",
  },
  {
    name: 'The held emails notice',
    list: 'heldEmailsNoticeQuery',
    render: () => <HeldEmailsNotice />,
    failure: null,
  },
  {
    name: 'The auto-update policies',
    list: 'osPoliciesTableQuery',
    render: () => <SoftwareOsSettingsPage />,
    failure: "Couldn't load the OS update settings.",
  },
  {
    name: 'The incident defaults',
    list: 'incidentDefaultsSettingQuery',
    render: () => <SoftwareOsSettingsPage />,
    failure: "Couldn't load the OS update settings.",
  },
  // Software.
  {
    name: 'Adopt Software',
    list: 'softwareAdoptViewQuery',
    render: () => <SoftwareAdoptView softwareId="software-1" />,
    failure: "Couldn't load this software.",
    keeps: 'Adopt Software',
  },
  {
    name: "A software's Auto-Update",
    list: 'softwareAutoUpdateViewQuery',
    render: () => <SoftwareAutoUpdateView softwareId="software-1" />,
    failure: "Couldn't load",
  },
  // Client identity.
  {
    name: 'Join Profiles',
    list: 'joinProfilesModalQuery',
    render: () => <JoinProfilesModal firstId="person-1" secondId="person-2" onClose={noop} onJoined={noop} />,
    failure: "Couldn't read these two profiles.",
    keeps: 'Cancel',
  },
  {
    name: 'The suggestions of Link Accounts',
    list: 'joinCandidatesTableQuery',
    render: () => (
      <JoinCandidates
        personId="person-1"
        search={null}
        layout={SUGGESTIONS_LAYOUT}
        empty="no one"
        errorMessage="Couldn't read them."
        onJoin={noop}
      />
    ),
    failure: "Couldn't read them.",
  },
  {
    name: "A customer's possible duplicates",
    list: 'possibleDuplicatesTableQuery',
    render: () => <PossibleDuplicatesView organizationId="org-1" />,
    failure: "Couldn't load the possible duplicates.",
    keeps: 'Possible Duplicates',
  },
  {
    name: 'The possible duplicates of the Users tab',
    list: 'possibleDuplicatesBannerQuery',
    render: () => <PossibleDuplicatesBanner organizationId="org-1" />,
    failure: "Couldn't load the possible duplicates.",
  },
  // The setup.
  {
    name: 'The setup card',
    list: 'tenantOnboardingAutoDetectRelayQuery',
    render: () => <InitialSetupCard />,
    failure: "Couldn't load your setup steps.",
  },
  {
    name: 'The setup wizard',
    list: 'tenantOnboardingAutoDetectRelayQuery',
    render: () => <SetupWizard />,
    failure: "Couldn't load your setup.",
  },
];

const SCRIPT = { __typename: 'Script', id: 'script-1', name: 'Restart the spooler' };

const person = (id: string) => ({
  __typename: 'Profile',
  id,
  displayName: id === 'person-1' ? 'Ana Page' : 'Bo Other',
  createdAt: '2026-12-01T10:00:00Z',
  editableFields: [],
});

const harness = droppedPageHarness({
  answers: {
    heldEmailsNoticeQuery: { heldEmailCount: 3 },
    useTagValueSuggestions_valueSuggestionsQuery: { tagValueSuggestions: ['lviv'] },
    useTagValueSuggestions_valueSuggestionsRefetchQuery: { tagValueSuggestions: ['lviv'] },
    scriptsRunPickerRelayQuery: { scripts: { edges: [{ cursor: '1', node: SCRIPT }] } },
    scriptDetailRelayQuery: { script: SCRIPT },
    profileDetailViewQuery: ({ id }) => ({
      profile: {
        __typename: 'Profile',
        id,
        directoryAccounts: ['account-1', 'account-2'].map(account => ({
          id: account,
          status: OrgUserStatus.ACTIVE,
          readOnlyReasons: [],
        })),
        aliases: [],
        otherNames: [],
      },
    }),
    groupDetailViewQuery: ({ id }) => ({ directoryGroup: { id, readOnlyReasons: [] } }),
    groupMembersTableQuery: ({ id }) => ({ directoryGroup: { id } }),
    mailboxDetailViewQuery: { mailbox: { actions: [] } },
    articleDetailContentQuery: { knowledgeBaseItem: { type: KnowledgeBaseItemType.ARTICLE, name: 'Reset a password' } },
    joinProfilesModalQuery: ({ firstId, secondId }) => ({
      joinPreview: { keep: person(firstId), fold: person(secondId), suggestedKeepId: firstId, blockedBy: null },
    }),
    // One line, which names the filter it was read with.
    deviceLogsListQuery: ({ filter }) => ({
      deviceLogs: {
        edges: [
          {
            cursor: '1',
            node: {
              __typename: 'DeviceLogEntry',
              timestamp: '2026-12-23T10:00:00Z',
              agentTimestamp: null,
              level: DeviceLogLevel.INFO,
              message: `a line of ${filter.levels.join()}`,
              machineId: 'machine-1',
              hostname: 'DESKTOP-1',
              count: 1,
            },
          },
        ],
      },
    }),
  },
});

/** The page's text, a modal's (drawn outside it) included. */
const drawn = () => document.body.textContent ?? '';
const retryButton = () =>
  [...document.querySelectorAll('button')].find(button => /^(retry|try again)/i.test(button.textContent ?? ''));

beforeAll(async () => {
  await loadArtifacts();
});
beforeEach(() => {
  stubLayoutApis();
  // The REST reads beside these never answer.
  vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
  useOnboardingStore.setState({ isLoaded: true, tenant: { completed: false, completedSteps: [] } } as never);
  harness.setup();
});
afterEach(() => {
  harness.teardown();
  vi.unstubAllGlobals();
});

/** A part of the page that mounts, with a boundary of its own, when a test says so. */
let mountBeside: () => void = noop;
function Beside() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    mountBeside = () => setMounted(true);
  }, []);
  return mounted && <ContentErrorBoundary>beside it</ContentErrorBoundary>;
}

describe.each(READERS)('$name', ({ list, render, failure, keeps, noRetry }) => {
  // A boundary takes its key when it is built, and one under a Suspense is built again each time the loading page is.
  it('reads once when another part of the page mounts while it loads', async () => {
    harness.state.holding.add(list);
    await harness.show(
      <>
        {render()}
        <Beside />
      </>,
    );
    await harness.settleUntil(() => harness.state.held.length > 0);
    await act(async () => mountBeside());
    await harness.settle(50);
    expect(drawn()).toContain('beside it');

    harness.state.holding.clear();
    await harness.answerHeldReads();
    await harness.settle(400);
    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(list)).toHaveLength(1);
  });

  it('draws its answer when mounted again after the store dropped it, reading it once more', async () => {
    await harness.loseThePage(render, list);
    const before = harness.reads(list).length;

    await harness.show(render());
    await harness.settleUntil(() => harness.reads(list).length > before || harness.state.errors.length > 0);
    await harness.settle(50);

    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(list)).toHaveLength(before + 1);
  });

  it.runIf(failure === null)('draws nothing where its read failed, and the page stays', async () => {
    harness.state.failing.add(list);
    await harness.show(<RouteErrorPage>{render()}</RouteErrorPage>);
    await harness.settleUntil(() => harness.state.errors.length > 0);
    await harness.settle(50);
    expect(drawn()).toBe('');
  });

  it.runIf(failure !== null)('keeps a failed read in its place, and reads it again on Retry', async () => {
    harness.state.failing.add(list);
    await harness.show(<RouteErrorPage>{render()}</RouteErrorPage>);
    await harness.settleUntil(() => harness.state.errors.length > 0);
    await harness.settle(50);

    expect(drawn()).not.toContain('the route error page');
    expect(drawn()).toContain(keeps ?? '');
    expect(drawn()).toContain(failure);
    if (noRetry) return;

    harness.state.failing.clear();
    const before = harness.reads(list).length;
    await act(async () => retryButton()?.click());
    await harness.settleUntil(() => !drawn().includes(failure ?? ''));
    expect(harness.reads(list)).toHaveLength(before + 1);
    expect(drawn()).not.toContain(failure);
  });
});

/** The button, tab or radio that reads `name`. */
function control(name: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>('button, label, [role="radio"], [role="tab"]')].find(
    element => element.textContent?.includes(name),
  );
  if (!found) throw new Error(`No control named "${name}"; drawn "${drawn()}"`);
  return found;
}

const press = async (name: string) => {
  await act(async () => control(name).click());
  await harness.settle(50);
};

/** A reader a control on its own page takes away and brings back: the page, and a boundary around it, stay. */
describe('a reader swapped on its page', () => {
  /** The way back: the errors it met, and the reads it sent. */
  async function comesBack(
    visit: () => Promise<void>,
    list: string,
    leave: () => Promise<void>,
    which?: (variables: Variables) => boolean,
  ) {
    await harness.loseTheAnswer(visit, list, leave, which);
    const before = harness.reads(list, which).length;
    await visit();
    await harness.settleUntil(() => harness.reads(list, which).length > before || harness.state.errors.length > 0);
    await harness.settle(50);
    return { errors: messages(harness.state.errors), newReads: harness.reads(list, which).length - before };
  }

  /** What the page draws only at times (a toolbar over a list that has items, a modal's picker), under its boundary. */
  let draw: (on: boolean) => void = noop;
  function Page({ children }: { children: ReactNode }) {
    const [on, setOn] = useState(true);
    useEffect(() => {
      draw = setOn;
    }, []);
    return <ContentErrorBoundary message="the page's own failure">{on && children}</ContentErrorBoundary>;
  }

  it.each([
    {
      name: "a device picker's devices",
      list: 'devicesPageRelayQuery',
      render: () => (
        <DeviceListPicker
          tableStorageKey={DEVICE_PICKER_TABLE_KEY.runScript}
          getDeviceKey={device => device.id}
          selected={[]}
          onSelectionChange={noop}
        />
      ),
    },
    {
      name: "the scripts list's tags",
      list: 'scriptTagsRelayFilterQuery',
      render: () => <ScriptsTagFilter search="" onSearchChange={noop} tagIds={[]} onTagIdsChange={noop} />,
    },
    {
      name: "the knowledge base's tags",
      list: 'useKnowledgeBaseTagsQuery',
      render: () => <KnowledgeBaseTagsRow parentId={null} archived={false} selectedIds={[]} onAdd={noop} />,
    },
  ])('draws $name again when the page brings them back', async ({ list, render }) => {
    let opened = false;
    const back = await comesBack(
      async () => {
        if (opened) return act(async () => draw(true));
        opened = true;
        return harness.show(<Page>{render()}</Page>);
      },
      list,
      () => act(async () => draw(false)),
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
  });

  it.each([
    { name: 'a group', path: '/customers/group', list: 'groupDetailViewQuery', Page: CustomerGroupPage },
    { name: 'a user', path: '/users/details', list: 'profileDetailViewQuery', Page: UserDetailsPage },
    {
      name: 'a mailbox',
      path: '/settings/email-to-ticket/details',
      list: 'mailboxDetailViewQuery',
      Page: MailboxDetailsPage,
    },
    {
      name: 'a cloud tenant',
      path: '/cloud-tenant-management/details',
      list: 'tenantDetailContentQuery',
      Page: TenantDetailsPage,
    },
    {
      name: 'an article',
      path: '/knowledge-base/details',
      list: 'articleDetailContentQuery',
      Page: ArticleDetailsPage,
    },
    {
      name: 'an incident',
      path: '/incidents/details',
      list: 'useIncidentGroupSourceQuery',
      Page: IncidentDetailsPage,
      typename: INSIGHT_GROUP_TYPENAME,
    },
  ])('draws $name again after another one on the same page', async ({ path, list, Page: Details, typename }) => {
    const [record, another] = ['record-1', 'record-2'].map(id => (typename ? toGlobalId(typename, id) : id));
    const open = (id: string) => () => act(async () => env.go(`${path}?id=${encodeURIComponent(id)}`));
    let opened = false;
    const back = await comesBack(
      async () => {
        await open(record)();
        if (!opened) await harness.show(<Details />);
        opened = true;
        await harness.settle(50);
      },
      list,
      open(another),
      variables => Object.values(variables).includes(record),
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
  });

  it("draws a person's account again after a look at another one", async () => {
    const pick = (account: string) => () =>
      act(async () => env.go(`/users/details?id=person-1&tab=licences&account=${account}`));
    let opened = false;
    const back = await comesBack(
      async () => {
        await pick('account-1')();
        if (!opened) await harness.show(<UserDetailsPage />);
        opened = true;
        await harness.settle(50);
      },
      'userLicencesTabQuery',
      pick('account-2'),
      ({ id }) => id === 'account-1',
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
  });

  it('draws the script again when it is picked after a step back, in Run Script', async () => {
    await harness.show(<RunScriptModal isOpen onClose={noop} machineId="machine-1" onViewDeviceLogs={noop} />);
    await harness.settleUntil(() => drawn().includes(SCRIPT.name));
    const back = await comesBack(
      () => press(SCRIPT.name),
      'scriptDetailRelayQuery',
      async () => {
        await press('Back');
        await harness.settleUntil(() => drawn().includes('Select Script') && drawn().includes(SCRIPT.name));
      },
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
    expect(drawn()).toContain('Run Script');
  });

  it("draws the devices again after a look at the criteria, on a schedule's Edit Devices", async () => {
    window.history.replaceState(null, '', '/scripts/schedules/devices?id=schedule-1');
    let opened = false;
    const back = await comesBack(
      async () => {
        if (opened) return press('Select Specific Devices');
        opened = true;
        return harness.show(<ScheduleDevicesPage />);
      },
      'scheduleDevicePickerRelayAssignedQuery',
      () => press('Select Devices by Criteria'),
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
  });

  it("draws a schedule's runs again after another tab", async () => {
    window.history.replaceState(null, '', '/scripts/schedules/details?id=schedule-1&tab=runs');
    let opened = false;
    const back = await comesBack(
      async () => {
        if (opened) return press('Schedule Runs');
        opened = true;
        // A link straight into the tab: the strip is drawn before the schedule has said which tabs it has.
        await harness.show(<ScheduleDetailsPage />);
        return harness.settle(50);
      },
      'scheduleRunsRelayQuery',
      () => press('Execution History'),
    );
    expect(back).toEqual({ errors: [], newReads: 1 });
  });
});

describe("a device's logs", () => {
  const MACHINES = ['machine-1'];
  const FILTERS = {
    ERROR: { levels: [DeviceLogLevel.ERROR] },
    WARN: { levels: [DeviceLogLevel.WARN] },
  };
  type Level = keyof typeof FILTERS;
  let pick: (level: Level) => void = noop;

  /** The list as the Device Logs tab draws it: a new filter is a new list, in a transition. */
  function Logs() {
    const [level, setLevel] = useState<Level>('ERROR');
    useEffect(() => {
      pick = next => startTransition(() => setLevel(next));
    }, []);
    return (
      <ContentErrorBoundary message="Couldn't load device logs." resetKey={level}>
        <DeviceLogsList
          listKey={level}
          machineIds={MACHINES}
          filter={FILTERS[level]}
          deviceHostname="DESKTOP-1"
          isPending={false}
          levelFilter={{ levels: FILTERS[level].levels, onChange: levels => pick(levels.at(-1) as Level) }}
          refreshMs={null}
          hasFilters
          onResetFilters={noop}
          selectedKey={null}
          onSelect={noop}
        />
      </ContentErrorBoundary>
    );
  }

  const readsOf = (level: Level) =>
    harness.reads('deviceLogsListQuery').filter(({ variables }) => variables.filter.levels[0] === level);
  const choose = (level: Level) => act(async () => pick(level));

  it('are read once when the tab opens', async () => {
    await harness.show(<Logs />);
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));
    await harness.settle(50);
    expect(drawn()).toContain('a line of ERROR');
    expect(harness.reads('deviceLogsListQuery')).toHaveLength(1);
  });

  it('are read once when another part of the page mounts while they load', async () => {
    harness.state.holding.add('deviceLogsListQuery');
    await harness.show(
      <>
        <Logs />
        <Beside />
      </>,
    );
    await harness.settleUntil(() => harness.state.held.length > 0);
    await act(async () => mountBeside());
    await harness.settle(50);
    expect(drawn()).toContain('beside it');
    harness.state.holding.clear();
    await harness.answerHeldReads();
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));
    await harness.settle(50);
    expect(drawn()).toContain('a line of ERROR');
    expect(harness.reads('deviceLogsListQuery')).toHaveLength(1);
  });

  it('keep the rows of the last filter while the next one is read', async () => {
    await harness.show(<Logs />);
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));

    harness.state.holding.add('deviceLogsListQuery');
    await choose('WARN');
    await harness.settleUntil(() => harness.state.held.length > 0);
    await harness.settle(400);
    expect(drawn()).toContain('a line of ERROR');
    expect(readsOf('WARN')).toHaveLength(1);

    harness.state.holding.clear();
    await harness.answerHeldReads();
    await harness.settleUntil(() => drawn().includes('a line of WARN'));
    expect(drawn()).toContain('a line of WARN');
    expect(drawn()).not.toContain('a line of ERROR');
    expect(readsOf('WARN')).toHaveLength(1);
  });

  it('draw their rows when a filter is picked again', async () => {
    let shown = false;
    let otherRows: ReturnType<typeof harness.keep> | null = null;
    await harness.loseTheAnswer(
      async () => {
        await (shown ? choose('ERROR') : harness.show(<Logs />));
        shown = true;
        await harness.settleUntil(() => drawn().includes('a line of ERROR'));
      },
      'deviceLogsListQuery',
      async () => {
        await choose('WARN');
        await harness.settleUntil(() => drawn().includes('a line of WARN'));
        otherRows ??= harness.keep('deviceLogsListQuery', readsOf('WARN')[0]?.variables);
      },
    );
    expect(drawn()).toContain('a line of WARN');

    const before = readsOf('ERROR').length;
    await choose('ERROR');
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));
    expect(messages(harness.state.errors)).toEqual([]);
    expect(drawn()).toContain('a line of ERROR');
    expect(readsOf('ERROR')).toHaveLength(before + 1);
  });

  it('keep the Level filter in place, and the focus on it, while and after its lines are read', async () => {
    await harness.show(<Logs />);
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));
    const funnel = [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')].find(
      button => button.textContent?.trim() === 'Level',
    );
    const inDropdown = (text: string) =>
      [...document.querySelectorAll<HTMLElement>('[data-portaled-layer] button')].find(
        button => button.textContent?.trim() === text,
      );
    harness.state.holding.add('deviceLogsListQuery');
    await act(async () => funnel?.click());
    await act(async () => inDropdown('WARN')?.click());
    await act(async () => inDropdown('Apply')?.click());
    await harness.settleUntil(() => harness.state.held.length > 0);
    expect(funnel?.isConnected).toBe(true);
    expect(document.activeElement).toBe(funnel);

    harness.state.holding.clear();
    await harness.answerHeldReads();
    await harness.settleUntil(() => drawn().includes('a line of WARN'));
    expect(drawn()).toContain('a line of WARN');
    expect(drawn()).not.toContain('a line of ERROR');
    expect(funnel?.isConnected).toBe(true);
    expect(document.activeElement).toBe(funnel);
  });

  it('say so under the tab when a filter fails, and read it again on Retry', async () => {
    await harness.show(<Logs />);
    await harness.settleUntil(() => drawn().includes('a line of ERROR'));
    harness.state.failing.add('deviceLogsListQuery');
    await choose('WARN');
    await harness.settleUntil(() => drawn().includes("Couldn't load device logs."));
    expect(drawn()).toContain("Couldn't load device logs.");

    harness.state.failing.clear();
    await act(async () => retryButton()?.click());
    await harness.settleUntil(() => drawn().includes('a line of WARN'));
    expect(drawn()).toContain('a line of WARN');
    expect(readsOf('WARN')).toHaveLength(2);
  });
});

describe("a tag's values", () => {
  const SUGGESTIONS = 'useTagValueSuggestions_valueSuggestionsQuery';
  const Tag = () => <TagsEditor tags={[{ id: 'tag-1', key: 'site', values: ['kyiv'] }]} onTagsChange={noop} />;
  /** The tag's row holds its key, then its values. */
  const valuesInput = () => [...document.querySelectorAll('input')].at(-1);

  it('are suggested again when the editor is opened again', async () => {
    await harness.loseThePage(() => <Tag />, SUGGESTIONS);
    const before = harness.reads(SUGGESTIONS).length;

    await harness.show(<Tag />);
    await harness.settleUntil(() => harness.reads(SUGGESTIONS).length > before || harness.state.errors.length > 0);
    await harness.settle(50);
    expect(messages(harness.state.errors)).toEqual([]);
    expect(harness.reads(SUGGESTIONS)).toHaveLength(before + 1);

    await act(async () => valuesInput()?.focus());
    await act(async () => valuesInput()?.click());
    await harness.settleUntil(() => drawn().includes('lviv'));
    expect(drawn()).toContain('lviv');
  });

  it('stay typeable when their suggestions fail', async () => {
    harness.state.failing.add(SUGGESTIONS);
    await harness.show(
      <RouteErrorPage>
        <Tag />
      </RouteErrorPage>,
    );
    await harness.settleUntil(() => harness.state.errors.length > 0);
    await harness.settle(50);

    const inputs = [...document.querySelectorAll('input')];
    expect(drawn()).toContain('kyiv');
    expect(inputs.length).toBeGreaterThan(1);
    expect(inputs.filter(input => input.disabled)).toEqual([]);
  });
});
