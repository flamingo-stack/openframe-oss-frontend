'use client';

import {
  agentVersionStatuses,
  DEFAULT_DEVICES_LIST_STATUSES,
  type DeviceStatusDisplay,
  useDeviceStatusDisplay,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { AnnouncementBarView, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { fetchQuery, useRelayEnvironment } from 'react-relay';
import type { outdatedClientCountRelayQuery } from '@/__generated__/outdatedClientCountRelayQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { outdatedClientCountRelayQuery as query } from '@/graphql/devices/outdated-client-count-relay';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { routes } from '@/lib/routes';
import { useDeviceStatusReady, useManagedStatusSupported } from './device-status-support-gate';
import { useSubscriptionOpen } from './subscription-lock/subscription-guard';

/** What the bar reads before it asks: `list: false` reads nothing and sends nothing. */
const IDLE_VARIABLES = { filter: null, list: false } as const;

/**
 * The base the bar counts under: the default Devices list's statuses less those whose devices never show the
 * outdated mark (`agentVersionStatuses`), so the number agrees with the list's Outdated filter. In the lifecycle
 * display no pending-deletion device asks for a reinstall; the legacy display tags one OUTDATED, so there the bar
 * counts it as its list does. Built when the bar asks, never when the module loads: only then does the tab know
 * whether the backend's status enum has MANAGED (`DeviceStatusSupportGate`), and a base built before it left MANAGED
 * out, counting none of the migrated devices.
 */
function outdatedClientCountVariables(display: DeviceStatusDisplay, managed: boolean) {
  return {
    filter: toRelayDeviceFilter({ statuses: agentVersionStatuses(DEFAULT_DEVICES_LIST_STATUSES, display) }, managed),
    list: true,
  };
}

/**
 * How many devices run an OpenFrame client below the server's supported version; 0 while the answer is out, when it
 * fails, or when `enabled` is off. The threshold is the server's: nothing here compares versions.
 *
 * Asked once the subscription is open (`useSubscriptionOpen`: this is automatic traffic, so it waits below the guard
 * like the heartbeat), on app load and again each time the user enters the Devices section, where a reinstall is most
 * likely to have changed it. No polling. Never suspends or throws: a failure costs the bar, never the shell.
 *
 * The bar sits above `DeviceStatusSupportGate`, so it also waits for what the base is built from, as the gate does
 * (`useDeviceStatusReady`), and builds its base with the answer as an input (`useManagedStatusSupported`): a probe that
 * answers after the gate stopped waiting asks again with MANAGED, as the page below the gate is remounted for it
 * (CU-17tkuw6e5x4).
 */
export function useOutdatedClientCount(enabled: boolean): number {
  const environment = useRelayEnvironment();
  const open = useSubscriptionOpen();
  const statusesReady = useDeviceStatusReady();
  const display = useDeviceStatusDisplay();
  // RBAC: the count and the list it opens are the Devices area's, so without its View there is no bar.
  const mayView = usePermissionGate('DEVICES_VIEW') === 'allowed';
  const asking = enabled && open && statusesReady && mayView;
  const inDevices = usePathname()?.startsWith(routes.devices.list) ?? false;
  // A memo the effect below needs: it asks again whenever `variables` changes identity.
  const managed = useManagedStatusSupported();
  const variables = useMemo(
    () => (asking ? outdatedClientCountVariables(display, managed) : IDLE_VARIABLES),
    [asking, display, managed],
  );

  const { data } = useNonSuspendingQuery<outdatedClientCountRelayQuery>(query, variables, asking);

  // Entering the Devices section asks again; the store-only read above shows the answer when it lands.
  useEffect(() => {
    if (!asking || !inDevices) return undefined;
    const subscription = fetchQuery<outdatedClientCountRelayQuery>(environment, query, variables, {
      fetchPolicy: 'network-only',
    }).subscribe({ error: () => undefined });
    return () => subscription.unsubscribe();
  }, [asking, inDevices, environment, variables]);

  if (!asking) return 0;
  return data.deviceFilters?.clientOutdated.find(option => option.value === 'true')?.count ?? 0;
}

export const OUTDATED_CLIENT_MESSAGE = 'Some devices run an outdated agent. Reinstall it to keep them connected.';
/** What the bar says on a phone, where the full message is cut off. */
export const OUTDATED_CLIENT_SHORT_MESSAGE = 'Some devices need the agent reinstalled.';

/**
 * App-wide bar for devices whose OpenFrame client is too old to update itself: it stays stuck until it is
 * reinstalled. Manage Devices opens the Devices list with those devices first.
 *
 * Not dismissible (the design has no close): it goes away when the last outdated client is reinstalled. It takes the
 * layout's `topBar` slot only when no billing bar and no hub announcement holds it (see `AppLayout`), so it never hides
 * an announcement.
 *
 * Height, type scale and CTA size are `AnnouncementBarView`'s and are not negotiable (its freeze notice); only the
 * surface colour and the slots are ours, as for the billing bars.
 *
 * The bar is one truncating line, and the full message does not fit a phone (CU-17tkuw67m8q): below `sm` it says
 * the short version, agreed with the PM, and from `sm` up, where the full one fits, the full one. Only the shown
 * one is read out: the other is `display: none`.
 */
export function OutdatedClientBar({ onManage }: { onManage: () => void }) {
  return (
    <AnnouncementBarView
      className="app-top-bar shrink-0 bg-ods-error text-ods-text-on-accent md:min-h-12"
      contentClassName="cursor-pointer md:cursor-default"
      onContentClick={onManage}
      startAdornment={<AlertTriangleIcon className="size-[var(--icon-size-icon-size)] shrink-0" />}
      title={
        <p className="mb-0 truncate text-h6">
          <span className="sm:hidden">{OUTDATED_CLIENT_SHORT_MESSAGE}</span>
          <span className="hidden sm:inline">{OUTDATED_CLIENT_MESSAGE}</span>
        </p>
      }
      actionBlock={
        <Button variant="outline" size="small" onClick={onManage}>
          Manage Devices
        </Button>
      }
    />
  );
}

/** Where Manage Devices goes: the Devices list, outdated clients first, nothing filtered out. */
export const OUTDATED_CLIENT_DEVICES_HREF = routes.devices.filtered({ sort: 'clientOutdated' });
