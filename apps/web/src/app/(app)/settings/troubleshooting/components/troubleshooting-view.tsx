'use client';

import {
  BuildingsIcon,
  MonitorOffIcon,
  Refresh01RightIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  DataTable,
  LoadingWhen,
  type PageActionButton,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useMemo, useState } from 'react';
import { DeviceLogDrawer } from '@/app/(app)/devices/components/tabs/device-logs/device-log-drawer';
import type { DeviceLogEntry } from '@/app/(app)/devices/components/tabs/device-logs/device-log-entry';
import { DeviceLogWindowLine } from '@/app/(app)/devices/components/tabs/device-logs/device-log-window-line';
import type { DeviceLogsModalPicks } from '@/app/(app)/devices/components/tabs/device-logs/device-logs-filter-modal';
import { DeviceLogsList } from '@/app/(app)/devices/components/tabs/device-logs/device-logs-list';
import { DeviceLogsToolbar } from '@/app/(app)/devices/components/tabs/device-logs/device-logs-toolbar';
import { useDeferredLogList } from '@/app/(app)/devices/hooks/use-deferred-log-list';
import {
  deviceLogParamReset,
  deviceLogParamSchema,
  useDeviceLogFilters,
} from '@/app/(app)/devices/hooks/use-device-log-filters';
import type { DeviceLogPreset } from '@/app/(app)/devices/utils/device-log-time';
import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';
import { ContentErrorBoundary, EmptyState } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { getRelayGraphqlErrors } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { usePickedDevices } from '../hooks/use-picked-devices';
import {
  pickedIdsFromParams,
  pickedOptions,
  picksWithoutUnknown,
  type UnknownPickParam,
  unknownPickFromErrors,
} from '../utils/troubleshooting-params';

/**
 * A tenant-wide list opens on the last hour: a day of every device's lines is a
 * firehose, and the trouble being looked for is usually happening now.
 */
const DEFAULT_RANGE: DeviceLogPreset = '1h';

// The log params with the page's own: see `deviceLogParamSchema`.
const PARAM_SCHEMA = defineParamSchema({
  ...deviceLogParamSchema(DEFAULT_RANGE),
  customer: { type: 'array', default: [] },
  device: { type: 'array', default: [] },
});

const NO_IDS: readonly string[] = [];

/** Under a customer filter the API skips lines whose agent does not report its customer yet. */
const CUSTOMER_EMPTY_DESCRIPTION =
  'Nothing from these customers matched the current range and filters. Lines from agents that do not report their customer yet are not included.';

/** A picked id the API does not know: a wrong, deleted or foreign id, typically from a link. */
const UNKNOWN_PICK_COPY: Record<UnknownPickParam, { icon: ReactNode; title: string; description: string }> = {
  customer: {
    icon: <BuildingsIcon />,
    title: 'Customer not found',
    description: 'The customer in this filter does not exist or was deleted. Clear it to see the logs.',
  },
  device: {
    icon: <MonitorOffIcon />,
    title: 'Device not found',
    description: 'The device in this filter does not exist or was deleted. Clear it to see the logs.',
  },
};

/**
 * Settings → Troubleshooting: every device's logs in one list, narrowed to the
 * picked customers and devices. The same list, drawer and filter controls as a
 * device's Device Logs tab, over `deviceLogs(machineIds:, organizationIds:)`
 * with both omitted for the whole tenant.
 */
export function TroubleshootingView() {
  const handleBack = useSafeBack(routes.settings.root());
  // Tri-state: a `customer` param must not reach the query before the flag has answered.
  const customerFilter = useFeatureFlagGate('device-logs-customer-filter');
  // The intent, not the URL, for the pickers and the list alike: see `useDeviceLogFilters`.
  const { pendingParams, setParam, setParams } = useApiParams(PARAM_SCHEMA);
  const filters = useDeviceLogFilters({ pendingParams, setParam, setParams }, { defaultRange: DEFAULT_RANGE });
  const { filter, anchor } = filters;

  const machineIds = useMemo(() => pickedIdsFromParams(pendingParams.device), [pendingParams.device]);
  // Off = the param is ignored, not sent: a link from an environment with the filter must still open here. Unanswered,
  // the list is already the filtered one, held below: with the answer it is asked for as it is, and the whole tenant's
  // logs never are.
  const organizationIds = useMemo(
    () => (customerFilter !== 'off' ? pickedIdsFromParams(pendingParams.customer) : undefined),
    [customerFilter, pendingParams.customer],
  );
  // The anchor is part of the key: a custom range does not depend on it, and Refresh must still make a new list.
  const list = useMemo(
    () => ({
      key: `${organizationIds?.join(',') ?? ''}|${machineIds?.join(',') ?? ''}|${anchor}|${JSON.stringify(filter)}`,
      machineIds,
      organizationIds,
      filter,
    }),
    [machineIds, organizationIds, anchor, filter],
  );
  const { deferredList, isPending } = useDeferredLogList(list);
  // Held until the flag answered, and after an "off" until the list without the customers replaced the one with them.
  const listHeld =
    customerFilter === 'loading' || (customerFilter === 'off' && deferredList.organizationIds !== undefined);

  // The list's auto-refresh, as on every table: the picker beside the search, its interval in the URL (`logRefresh`).
  const { control: refresh, intervalMs } = useAutoRefresh({ prefix: 'log' });
  // Kept here, above the list: an open drawer does not close with a line that leaves it.
  const [selected, setSelected] = useState<{ key: string; entry: DeviceLogEntry } | null>(null);

  const hasFilters = filters.hasFilters || machineIds !== undefined || organizationIds !== undefined;
  // Each kind's names in one request, for the chips and the modal's fields: a link carries ids only.
  const customerNames = useProfileCustomers(customerFilter === 'on' && organizationIds ? organizationIds : NO_IDS);
  const deviceNames = usePickedDevices(machineIds ?? NO_IDS);
  const customers = customerFilter === 'on' ? (organizationIds ?? []) : [];

  const applyPicks = ({ customers: customer, devices: device, ...picks }: DeviceLogsModalPicks) =>
    // One write with the log params. A customer filter that is off, or not answered, leaves its param as it is.
    filters.applyPicks(picks, params => setParams({ ...params, device, ...(customerFilter === 'on' && { customer }) }));
  // One value out of a param; the raw values are matched trimmed, as they are read.
  const removePick = (param: UnknownPickParam, id: string) =>
    setParam(
      param,
      pendingParams[param].filter(value => value.trim() !== id),
    );
  const resetFilters = () => {
    filters.setSearch('');
    // One write for every param: a second `setParams` would re-base on a URL the first has not reached.
    setParams({ ...deviceLogParamReset(DEFAULT_RANGE), customer: [], device: [] });
  };

  // Retrying an id the API refused sends it again; dropping it from the URL is what recovers the list.
  const unknownPickFallback = (_retry: () => void, { isOffline, error }: { isOffline: boolean; error: unknown }) => {
    const unknown = isOffline ? null : unknownPickFromErrors(getRelayGraphqlErrors(error));
    if (!unknown) return null;
    const { icon, title, description } = UNKNOWN_PICK_COPY[unknown.param];
    return (
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        buttonLabel="Clear filter"
        onButtonClick={() =>
          setParam(unknown.param, picksWithoutUnknown(pendingParams[unknown.param], unknown.message))
        }
      />
    );
  };

  const actions: PageActionButton[] = [
    {
      label: 'Refresh',
      icon: <Refresh01RightIcon className="h-5 w-5 text-ods-text-secondary" />,
      variant: 'outline',
      onClick: filters.refresh,
      disabled: isPending,
    },
  ];

  // The list, which owns its boundary and draws its own skeleton in that boundary's scope.
  const logsList = (
    <DeviceLogsList
      listKey={deferredList.key}
      machineIds={deferredList.machineIds}
      organizationIds={deferredList.organizationIds}
      filter={deferredList.filter}
      isPending={isPending}
      levelFilter={{ levels: filters.levels, onChange: filters.changeLevels }}
      refreshMs={filters.rangeClosed ? null : intervalMs}
      hasFilters={hasFilters}
      onResetFilters={resetFilters}
      emptyDescription={deferredList.organizationIds ? CUSTOMER_EMPTY_DESCRIPTION : undefined}
      selectedKey={selected?.key ?? null}
      onSelect={(key, entry) => setSelected({ key, entry })}
    />
  );

  return (
    <PageLayout
      title="Troubleshooting"
      actions={actions}
      backButton={{ label: 'Back', onClick: handleBack }}
      className="bg-ods-bg px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {/* The toolbar pins, and the table's column header pins flush under it (`DataTable.Frame`). */}
      <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
        <DeviceLogsToolbar
          filters={filters}
          scope={{
            customerFilter,
            customers: pickedOptions(customers, customerNames.options, customerNames.isLoading ? 'Customer' : null),
            devices: pickedOptions(machineIds ?? NO_IDS, deviceNames.options, deviceNames.isLoading ? 'Device' : null),
            onRemoveCustomer: id => removePick('customer', id),
            onRemoveDevice: id => removePick('device', id),
          }}
          onApply={applyPicks}
          onResetFilters={resetFilters}
          refresh={refresh}
        />
        <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
          <DeviceLogWindowLine text={filters.timeWindow.text} />
          {/* The list's layout follows the app's table flag. The page scrolls, not the table: the toolbar and the header
            pin over the rows. The deferred key: the live one would remount a failed list and re-send it. */}
          <TableLayoutScope>
            <ContentErrorBoundary
              label="Troubleshooting"
              message="Couldn't load device logs."
              resetKey={deferredList.key}
              fallback={unknownPickFallback}
            >
              <LoadingWhen loading={listHeld}>{logsList}</LoadingWhen>
            </ContentErrorBoundary>
          </TableLayoutScope>
        </div>
      </DataTable.Frame>
      <DeviceLogDrawer entry={selected?.entry ?? null} onClose={() => setSelected(null)} />
    </PageLayout>
  );
}
