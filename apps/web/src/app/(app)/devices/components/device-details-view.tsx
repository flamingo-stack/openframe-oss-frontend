/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import type { ActionsMenuGroup, ActionsMenuItem, PageActionButton } from '@flamingo-stack/openframe-frontend-core';
import {
  getTabComponent,
  LoadError,
  NotFoundError,
  PageLayout,
  TabContent,
  TabNavigation,
  Tag,
} from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  DeviceConnectivityIcon,
  DeviceLifecycleTag,
  getDeviceName,
  useDeviceStatusDisplay,
  WarningBlock,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ViewGate } from '@/app/components/access/view-gate';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useAddressRouter } from '@/lib/address-router';
import { routes } from '@/lib/routes';
import { useTrackOpenView } from '../../mingo/context/use-track-open-view';
import { useDeviceActionsMenu } from '../hooks/use-device-actions-menu';
import { UNKNOWN_DEVICE_TITLE, useDeviceCustomerParents } from '../hooks/use-device-column-parents';
import { useDeviceDetails } from '../hooks/use-device-details';
import { useDevicePrimaryUserMenu } from '../hooks/use-device-primary-user-menu';
import { useDirectoryGate } from '../hooks/use-directory-gate';
import { useDeviceMdmMenu } from '../mdm/hooks/use-device-mdm-menu';
import type { Device } from '../types/device.types';
import { deviceHeaderStatus } from '../utils/device-header-status';
import { displayOsVersion, getUnsupportedTool, isDeviceStillConnecting } from '../utils/tool-connection-status';
import { CopyDeviceLinkButton } from './copy-device-link-button';
import { OutdatedClientBanner } from './outdated-client-banner';
import { RecordingStorageBanner } from './remote-sessions/recording-storage-banner';
import { RunScriptModal } from './run-script/run-script-modal';
import { deviceTabView } from './tabs/device-tab-view';
import { DeviceDirectoryGateContext, resolveDeviceTab, useDeviceTabs } from './tabs/device-tabs';

// Icon size for the "…" dropdown items only. The same registry feeds the header
// buttons, but there this class never applies: every button variant styles its glyphs
// with a `[&_svg]:h-*` descendant rule, which outranks a utility sitting on the svg
// itself (0,1,1 vs 0,1,0). Header glyph size is the button's to decide — don't try to
// set it from here. The token is 16px below md / 24px from md, the same scale the
// buttons and the menu's own icon cells use.
const DETAIL_ICON_SIZE = 'w-[var(--icon-size-icon-size)] h-[var(--icon-size-icon-size)]';

/**
 * Beside the title: whether the device is online right now (its connectivity icon, last seen on hover) and its
 * lifecycle tag (Figma 3324-6819), unless `tag` is false: a managed device in the lifecycle display says it in the
 * subtitle instead (`deviceHeaderStatus`). The desktop app adds the button that copies the device's link. While the
 * device is read, each draws its skeleton.
 */
function DeviceTitleAdornment({
  deviceId,
  device,
  tag,
}: {
  deviceId: string;
  device: Pick<Device, 'status' | 'connectivity' | 'lastSeen'> | null;
  tag: boolean;
}) {
  const loading = useLoadingScope() || !device;
  return (
    <span className="inline-flex shrink-0 items-center gap-[var(--spacing-system-xsf)]">
      <DeviceConnectivityIcon connectivity={device?.connectivity} lastSeen={device?.lastSeen} loading={loading} />
      {loading ? (
        <Tag label="" loading className="shrink-0" />
      ) : (
        tag && (
          <DeviceLifecycleTag
            status={device.status}
            connectivity={device.connectivity ?? null}
            className="shrink-0"
            pendingHint
          />
        )
      )}
      <CopyDeviceLinkButton deviceId={deviceId} />
    </span>
  );
}

interface DeviceDetailsViewProps {
  deviceId: string;
}

const DEFAULT_DEVICE_TAB = 'overview';

/** The page's frame, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

export function DeviceDetailsView({ deviceId }: DeviceDetailsViewProps) {
  const router = useAddressRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Derive the valid-tab set from the visible tabs (the single source of truth) so
  // disabled tabs (e.g. the commented-out `queries`) and flag-gated tabs the tenant
  // doesn't have are excluded automatically. Otherwise a URL like `?tab=queries`
  // would pass validation but render a blank panel (no component).
  const directoryGate = useDirectoryGate();
  const { deviceDetails, isLoading, error, missing, refreshError } = useDeviceDetails(deviceId);
  const requestedTab = searchParams.get('tab') ?? DEFAULT_DEVICE_TAB;
  const deviceTabs = useDeviceTabs(directoryGate, { osType: deviceDetails?.osType, requested: requestedTab });
  const deviceTabIds = deviceTabs.map(tab => tab.id);

  const activeTab = resolveDeviceTab(requestedTab, deviceTabIds, DEFAULT_DEVICE_TAB);

  // Controlled mode for TabNavigation: URL is the single source of truth.
  // Avoids a flicker bug in `urlSync` mode where the internal sync effect
  // briefly resets the active tab to the URL's previous value during navigation.
  //
  // Written with `history.replaceState`, not `router.replace`: a tab is a view of
  // the same page, and a router navigation re-renders the route's metadata — the
  // <title> is removed and re-inserted, so the browser tab (and the desktop
  // shell's window title) blinked empty on every switch. Next syncs a native
  // `replaceState` into `useSearchParams`, so the tab still follows the URL.
  // Re-based on the live search string, so params written beside `tab` survive.
  const handleTabChange = useCallback(
    (tabId: string) => {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tabId);
      window.history.replaceState(null, '', `${pathname}?${params.toString()}${window.location.hash}`);
    },
    [pathname],
  );

  const statusDisplay = useDeviceStatusDisplay();

  const [isScriptsModalOpen, setIsScriptsModalOpen] = useState(false);
  const [, forceUpdate] = useState({});

  // Force re-render every second to update relative time display
  useEffect(() => {
    const interval = setInterval(() => {
      forceUpdate({});
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // Handle action params from URL (e.g., from table dropdown navigation). Opening
  // the modal is derived state and happens during render — an effect draws the
  // page once without it, so arriving from the table shows a flash of the plain
  // detail view. Clearing the param stays in the effect: it is a navigation.
  // Running a script needs Manage on Script runs (RBAC, CU-17tkuw6b73x), as the menu's Run Script does: a bookmarked or
  // shared link waits for that answer, then opens the modal only if it is yes; either way the param is cleared.
  const runScripts = usePermissionGate('SCRIPT_RUNS_MANAGE');
  const runScriptRequested = searchParams.get('action') === 'runScript' && !isLoading && runScripts !== 'loading';
  const [handledRunScript, setHandledRunScript] = useState(false);
  if (runScriptRequested && !handledRunScript) {
    setHandledRunScript(true);
    if (runScripts === 'allowed') setIsScriptsModalOpen(true);
  }

  useEffect(() => {
    if (!runScriptRequested) return;
    // Clear the action param to avoid re-triggering
    const newParams = new URLSearchParams(searchParams.toString());
    newParams.delete('action');
    router.replace(`${pathname}${newParams.toString() ? `?${newParams.toString()}` : ''}`);
  }, [runScriptRequested, searchParams, router, pathname]);

  const normalizedDevice = deviceDetails;
  const fleetUnsupported = getUnsupportedTool(normalizedDevice, 'FLEET_MDM');

  // Register this device as the Mingo "open view" so the agent gets the user's
  // working context on the next message (cleared on unmount → recent views).
  useTrackOpenView(
    normalizedDevice
      ? {
          type: OPENFRAME_RECORD_KIND.DEVICE,
          id: deviceId,
          label: getDeviceName(normalizedDevice) || deviceId,
        }
      : null,
    { loading: isLoading },
  );

  const handleBack = useSafeBack(routes.devices.list);
  // The header's breadcrumbs: Devices / <device>, with its customer between them when opened from the customer's page.
  useColumnParents(useDeviceCustomerParents(deviceId, normalizedDevice, isLoading));

  const mdmMenu = useDeviceMdmMenu(normalizedDevice, { iconSize: DETAIL_ICON_SIZE });
  const commandsBlocked = mdmMenu.commandsBlockedReason !== null;
  const primaryUserMenu = useDevicePrimaryUserMenu(deviceId, normalizedDevice, { iconSize: DETAIL_ICON_SIZE });

  const {
    items: deviceMenuItems,
    dialogs: confirmationDialogs,
    actionAvailability,
  } = useDeviceActionsMenu(normalizedDevice, {
    deviceId,
    iconSize: DETAIL_ICON_SIZE,
    onRunScript: () => setIsScriptsModalOpen(true),
    navigateOnDestructive: true,
    commandsBlockedReason: mdmMenu.commandsBlockedReason,
  });

  const menuActions = useMemo<ActionsMenuGroup[]>(() => {
    const primaryItems: ActionsMenuItem[] = [];
    const destructiveItems: ActionsMenuItem[] = [];

    // A command an offline device cannot take is left out; one MDM keeps from it stays, greyed with the reason.
    if (actionAvailability?.runScriptEnabled || commandsBlocked) primaryItems.push(deviceMenuItems.runScript);
    if (deviceMenuItems.editDisplayName) primaryItems.push(deviceMenuItems.editDisplayName);
    if (actionAvailability?.manageFilesEnabled || commandsBlocked) primaryItems.push(deviceMenuItems.manageFiles);
    if (deviceMenuItems.reboot) primaryItems.push(deviceMenuItems.reboot);
    if (deviceMenuItems.delete) destructiveItems.push(deviceMenuItems.delete);

    const sections = [primaryItems, primaryUserMenu.items, mdmMenu.items, destructiveItems].filter(
      items => items.length > 0,
    );
    return sections.map((items, index) => ({ items, separator: index < sections.length - 1 }));
  }, [actionAvailability, commandsBlocked, deviceMenuItems, primaryUserMenu.items, mdmMenu.items]);

  const handleDeviceLogs = () => {
    const params = new URLSearchParams(window.location.search);
    params.set('tab', 'device-logs');
    // Add timestamp to force logs refresh
    params.set('refresh', Date.now().toString());
    router.push(`${window.location.pathname}?${params.toString()}`);
  };

  // A device that could not be read: the error under the page's title, so the header keeps its section and crumb.
  if (!isLoading && error && !missing) {
    return (
      <PageLoadFailure title="Device" listHref={routes.devices.list} className={PAGE_CLASS}>
        <LoadError message={`Error loading device: ${error}`} />
      </PageLoadFailure>
    );
  }

  if (!isLoading && !normalizedDevice) {
    return (
      <PageLoadFailure title="Device" listHref={routes.devices.list} className={PAGE_CLASS}>
        <NotFoundError message="Device not found" />
      </PageLoadFailure>
    );
  }

  // Top-level header buttons reuse the shared menu items registry — only the
  // `variant` field is appended to turn them into `PageActionButton`s. Their
  // shape depends on the device (its OS picks the Remote Shell shape), so while
  // it is read the header draws the same buttons as placeholders (`loadingActions`).
  const actions: PageActionButton[] = [
    ...(deviceMenuItems.remoteControl ? [{ ...deviceMenuItems.remoteControl, variant: 'outline' as const }] : []),
    { ...deviceMenuItems.remoteShell, variant: 'outline' },
    // A device pending deletion: its remote actions are disabled, and Force Delete is the one thing left to do.
    // The menu's red glyph would vanish on the red button, so the button draws its own in its text color.
    ...(deviceMenuItems.forceDelete
      ? [{ ...deviceMenuItems.forceDelete, icon: <TrashIcon />, variant: 'destructive' as const }]
      : []),
  ];

  // While the device is read the title and the subtitle are empty: the header draws their bars in the scope.
  const title = normalizedDevice ? getDeviceName(normalizedDevice) || UNKNOWN_DEVICE_TITLE : '';
  const lastUpdated = normalizedDevice?.updatedAt || normalizedDevice?.lastSeen;
  const updated = lastUpdated ? `Updated ${formatRelativeTime(lastUpdated)}` : undefined;
  // A refresh that failed leaves the loaded device on screen; the subtitle says it is not current until one works.
  const freshness = refreshError ? [updated, "Couldn't refresh"].filter(Boolean).join(' · ') : updated;
  const headerStatus = deviceHeaderStatus(normalizedDevice?.status, statusDisplay, freshness, mdmMenu.source?.status);
  const subtitle = normalizedDevice ? headerStatus.subtitle : '';

  return (
    // The page draws itself while the device is read: every part in the scope draws its own loading state
    // (the header's title and actions, the tab bar, the open tab).
    <LoadingWhen loading={isLoading}>
      {/* Core PageLayout's built-in TitleBlock; the device status rides inline with the
          title via the additive `titleAdornment` slot (no host-side header replica). */}
      <PageLayout
        title={title}
        subtitle={subtitle}
        // The real header always renders a subtitle ("Updated X ago"); reserved while loading.
        subtitleRow={isLoading ? 'always' : undefined}
        backButton={{ label: 'Back', onClick: handleBack }}
        actions={actions}
        menuActions={normalizedDevice ? menuActions : PENDING_PAGE_MENU}
        loadingActions={isLoading}
        actionsVariant="menu-primary"
        titleAdornment={
          <DeviceTitleAdornment deviceId={deviceId} device={normalizedDevice ?? null} tag={headerStatus.tag} />
        }
        className={PAGE_CLASS}
      >
        {/* An OS below Fleet's minimum: Fleet will never deploy here, so say why instead of "still connecting". The
          versions come from the backend's report (Machine.unsupportedTools). An optional part, like the strip below. */}
        {fleetUnsupported && (
          <div data-loading-optional>
            <AttentionAlert
              variant="error"
              title={`Fleet isn't supported on macOS ${displayOsVersion(fleetUnsupported.osVersion)}`}
              description={`Inventory, software, vulnerabilities and policies need macOS ${displayOsVersion(fleetUnsupported.minOsVersion)} or later. Upgrade macOS and Fleet installs automatically.`}
            />
          </div>
        )}

        {/* First-connect indication: shown only until every agent has registered per design; a later disconnect
          never re-triggers it. Only some devices are still connecting (an optional part). The design is a bare
          warning strip, so the component's outer card is neutralized — tailwind-merge keeps the overrides. */}
        {normalizedDevice && isDeviceStillConnecting(normalizedDevice) && (
          <div data-loading-optional>
            <WarningBlock
              title="Device is still connecting — some data and features aren't available yet."
              className="border-0 bg-transparent p-0"
            />
          </div>
        )}

        {normalizedDevice && <OutdatedClientBanner device={normalizedDevice} />}

        {/* Tenant-wide, so it shows whichever tab is open; nothing while storage has room. The page's own gap spaces
          both banners from the tabs. */}
        <RecordingStorageBanner data-loading-optional />

        {/* Tab Navigation */}
        <DeviceDirectoryGateContext.Provider value={directoryGate}>
          <TabNavigation tabs={deviceTabs} activeTab={activeTab} onTabChange={handleTabChange} staticLabels>
            {tabId => (
              <ViewGate permission={deviceTabView(tabId)}>
                <TabContent
                  activeTab={tabId}
                  TabComponent={getTabComponent(deviceTabs, tabId) ?? null}
                  componentProps={{
                    device: normalizedDevice,
                    mdm: mdmMenu.source,
                    primaryUser: primaryUserMenu.card,
                  }}
                />
              </ViewGate>
            )}
          </TabNavigation>
        </DeviceDirectoryGateContext.Provider>

        {/* Run Script — native Scripts modal (GraphQL run API). The legacy Tactical
          ScriptsModal was removed together with the Tactical RMM integration. */}
        {normalizedDevice && (
          <RunScriptModal
            isOpen={isScriptsModalOpen}
            onClose={() => setIsScriptsModalOpen(false)}
            machineId={normalizedDevice.machineId}
            onViewDeviceLogs={handleDeviceLogs}
          />
        )}

        {confirmationDialogs}
        {mdmMenu.dialogs}
      </PageLayout>
    </LoadingWhen>
  );
}
