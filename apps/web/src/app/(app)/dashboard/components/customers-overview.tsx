'use client';

import { DashboardInfoCard, EntityImage, TitleBlock, TruncateText } from '@flamingo-stack/openframe-frontend-core';
import { LoadingRegion, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { DEVICE_STATUS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { IdCardIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  LoadError,
  LoadingItems,
  LoadingWhen,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { EmptyState } from '@/app/components/shared';
import { useRevealHeld, useRevealPart } from '@/app/components/shared/reveal-together';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { getFullImageUrl } from '@/lib/image-url';
import { pluralize } from '@/lib/pluralize';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { CUSTOMERS_OVERVIEW_LIMIT, useCustomersOverview } from '../hooks/use-customers-overview';
import { DeviceStatusInfoCard, deviceStatusCardHref } from './devices-overview';

/** One row's grid: the customer card (full row on mobile/tablet, half from `lg`) then its two device cards. */
const CUSTOMER_ROW_CLASS = 'grid grid-cols-2 items-stretch gap-[var(--spacing-system-mf)] content-lg:grid-cols-4';

/** The customer card's value line (its website) and its icon slot override (the logo fills the tile, Figma). */
const CUSTOMER_CARD_CLASS = 'col-span-2 [&>div:first-child>span]:size-full';
/** With no device cards beside it the customer card takes the whole row. */
const CUSTOMER_CARD_ALONE_CLASS = cn(CUSTOMER_CARD_CLASS, 'content-lg:col-span-4');
const CUSTOMER_VALUE_CLASS = 'text-ods-text-secondary text-h6 content-md:text-h6';

/** The two device statuses a row counts, in order (titles and colours from the devices overview's one definition). */
const ROW_DEVICE_STATUSES = [DEVICE_STATUS.ONLINE, DEVICE_STATUS.OFFLINE] as const;

type CustomerRow = CustomersOverviewData['rows'][number];

/** A row's device cards over the customer it is handed; `null` while the customers are read (the cards' figures are bars). */
function DeviceCards({ org }: { org: CustomerRow | null }) {
  return ROW_DEVICE_STATUSES.map(status => {
    const online = status === DEVICE_STATUS.ONLINE;
    const count = org ? (online ? org.active : org.inactive) : 0;
    return (
      <DeviceStatusInfoCard
        key={status}
        status={status}
        loading={!org}
        value={count}
        percentage={org ? (online ? org.activePct : org.inactivePct) : undefined}
        href={
          org
            ? count > 0
              ? deviceStatusCardHref(status, [org.organizationId])
              : routes.devices.filtered({ organizationIds: [org.organizationId] })
            : undefined
        }
      />
    );
  });
}

/**
 * The customer card's title line: the name and its device count, both read. While loading (`org` null, or a loading
 * scope) each is a bar of its own type step.
 */
function CustomerTitle({ org, showDevices }: { org: CustomerRow | null; showDevices: boolean }) {
  const loading = useLoadingScope() || org == null;
  return (
    <div className="flex min-w-0 items-baseline gap-[var(--spacing-system-xs)]">
      {loading || org == null ? (
        <>
          <TextLineSkeleton type="h3" className="w-40 min-w-0" />
          {showDevices && <TextLineSkeleton type="h4" className="w-20 shrink-0" />}
        </>
      ) : (
        <>
          <div className="min-w-0">
            <TruncateText variant="h3">{org.name}</TruncateText>
          </div>
          {showDevices && (
            <span className="shrink-0 text-ods-text-secondary text-h4">({pluralize(org.total, 'device')})</span>
          )}
        </>
      )}
    </div>
  );
}

/**
 * One customer's row, loaded or loading (`org` null): the customer card, then its two device cards. While loading the
 * customer's logo, name and device count are read, so its icon and title line are bars. A person without View on
 * Devices gets the customer alone (`showDevices`): its counts would read as "no devices".
 */
function CustomerOverviewRow({ org, showDevices }: { org: CustomerRow | null; showDevices: boolean }) {
  return (
    <div data-loading-item className={CUSTOMER_ROW_CLASS}>
      {/* Customer column — full row on mobile/tablet, half row on desktop.
          The `[&>div:first-child>span]` override enlarges the card's icon
          slot content so the customer logo fills the tile (Figma). */}
      <DashboardInfoCard
        loading={!org}
        iconLoading
        className={showDevices ? CUSTOMER_CARD_CLASS : CUSTOMER_CARD_ALONE_CLASS}
        icon={
          org && (
            <EntityImage
              src={getFullImageUrl(org.imageUrl, org.imageHash)}
              alt={org.name}
              className="size-full rounded-none border-0 content-md:size-full"
            />
          )
        }
        titleSlot={<CustomerTitle org={org} showDevices={showDevices} />}
        value={org ? org.websiteUrl || 'Organization' : ''}
        valueClassName={CUSTOMER_VALUE_CLASS}
        href={org ? routes.customers.details(org.organizationId) : undefined}
      />
      {showDevices && <DeviceCards org={org} />}
    </div>
  );
}

type CustomersOverviewData = ReturnType<typeof useCustomersOverview>;

/** The customers, read; in its loading form until the page shows its sections (`RevealTogether`). */
export function CustomersOverviewSection() {
  const customers = useCustomersOverview(CUSTOMERS_OVERVIEW_LIMIT);
  useRevealPart('customers', !(customers.loading && customers.rows.length === 0));
  return (
    <LoadingWhen loading={useRevealHeld()}>
      <CustomersOverview customers={customers} />
    </LoadingWhen>
  );
}

/** The section over the customers it is handed; with none (or in a loading scope) its rows draw their loading state. */
export function CustomersOverview({ customers }: { customers?: CustomersOverviewData }) {
  const showDevices = usePermissionGate('DEVICES_VIEW') !== 'denied';
  // Initial load only (no rows yet): a refetch keeps the rows on screen.
  const loading = useLoadingScope() || !customers || (customers.loading && customers.rows.length === 0);

  const organizationRows = (() => {
    if (loading || !customers) {
      return (
        <LoadingRegion label="Loading customers overview" className="contents">
          <LoadingItems count={CUSTOMERS_OVERVIEW_LIMIT}>
            {() => <CustomerOverviewRow org={null} showDevices={showDevices} />}
          </LoadingItems>
        </LoadingRegion>
      );
    }
    const { rows, error, isOffline, canClaimEmpty, refresh } = customers;

    if (error || isOffline) {
      // `LoadError`, not the inline `SectionLoadError`: this section has no
      // surviving cards to caption, so the error replaces its content. The raw
      // exception text is deliberately not shown — it reached here as
      // "Invalid organizations overview response structure".
      return <LoadError {...loadErrorProps(isOffline, "Couldn't load customers.", () => refresh())} />;
    }

    // `canClaimEmpty`, not a bare length check: offline the query PAUSES and
    // `rows` falls back to the empty constant, which this section reported as
    // "No Customers added yet" — a claim about the tenant made with no answer
    // from it. The two sibling sections gate on the same flag.
    if (canClaimEmpty && rows.length === 0) {
      return (
        <EmptyState
          icon={<IdCardIcon />}
          title="No Customers added yet"
          description="Add your first Customer to get started"
        />
      );
    }

    return rows.map(org => <CustomerOverviewRow key={org.id} org={org} showDevices={showDevices} />);
  })();

  return (
    <div>
      <TitleBlock title="Customers Overview" />

      <div className="flex flex-col gap-[var(--spacing-system-mf)]">{organizationRows}</div>
    </div>
  );
}
