'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  DashboardInfoCard,
  LoadError,
  PageLayout,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { usageViewQuery as UsageViewQueryType, usageViewQuery$data } from '@/__generated__/usageViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { OpenframeProduct } from '@/generated/schema-enums';
import { formatCount } from '@/lib/format-number';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { BillingRow, SectionBlock } from '../shared/billing-section';
import { deviceAllocation } from '../shared/device-allocation';

/**
 * Consumption-only query. Deliberately NOT the billing page's query: it asks for
 * usage counters and committed quantities, and for nothing priced — no
 * `nextPayment`, no `pendingInvoices`, no option `price`. The builds that render
 * this are the ones not allowed to show payments (see `billing-visibility.ts`),
 * so pricing data must not even reach the device.
 *
 * The device figures come through `deviceAllocation`, the reader the billing
 * page's own counter uses: it selects the count and the committed quantity and
 * no price, which is what lets this query spread it — and what keeps the two
 * pages from disagreeing on whether a workspace is over its limit.
 */
const usageViewQuery = graphql`
  query usageViewQuery {
    subscription {
      id
      products {
        name
      }
      usage {
        activeDevices
        inactiveDevices
        aiTokensUsed
      }
      ...deviceAllocation_subscription
    }
  }
`;

const PAGE_TITLE = 'Usage';
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

/**
 * Payment-free variant of the Billing & Usage page, rendered when the payment UI
 * is hidden for this build.
 *
 * The line it draws is *purchasing mechanism*, not *any mention of the account*:
 * App Store Guideline 3.1.1 bans prices, plans, and CTAs that lead to a non-IAP
 * purchase, so what stays is how much the workspace consumes and how that
 * compares to its limits — the operational half of the page.
 *
 * Kept:  usage counters + progress, the entitlement limits behind them, and
 *        limit warnings (worded without the pay-as-you-go/upgrade framing the
 *        billing page uses — see `device-allocation.ts`).
 * Dropped: prices, Next Payment, invoices, trial/plan-end dates, "Package"/
 *        "Pay as you go" labels, and every Update/Activate/Pay/Cancel action.
 */
export function UsageView({ loading = false }: { loading?: boolean }) {
  // Every wait (the page's gates: `loading`; the query: the Suspense boundary) is the same page in a loading scope,
  // and a failed read keeps the page's title and Back above the error.
  return (
    <ContentErrorBoundary
      label="Usage"
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure title={PAGE_TITLE} listHref={routes.settings.root()} className={PAGE_CLASS}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load usage.", retry)} />
        </PageLoadFailure>
      )}
    >
      <UsageBody loading={loading} />
    </ContentErrorBoundary>
  );
}

function UsageBody({ loading }: { loading: boolean }) {
  return (
    <LoadingSuspense gated={loading} label="Loading usage">
      <UsageReader />
    </LoadingSuspense>
  );
}

function UsageReader() {
  // In a loading scope (its boundary's fallback, or the page's gates) it draws the page with no data and runs no read.
  if (useLoadingScope()) return <UsageScreen data={null} />;
  return <UsageQuery />;
}

function UsageQuery() {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<UsageViewQueryType>(
    usageViewQuery,
    {},
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      // PAST_DUE leaves this page open while the subscription gate stays shut
      // for the rest of the app — see `subscription-gate.ts`.
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );
  return <UsageScreen data={data} />;
}

/** The page drawn from its query's answer; `data` is `null` while it loads (it draws itself in a loading scope). */
function UsageScreen({ data }: { data: usageViewQuery$data | null }) {
  const loading = useLoadingScope() || data == null;
  const handleBack = useSafeBack(routes.settings.root());
  const subscription = data?.subscription ?? null;
  const device = subscription ? deviceAllocation(subscription) : null;
  // While it loads, both cards and both sections: the typical subscription carries the AI product, and only this read
  // says whether it does (no flag or catalog knows it before).
  const hasAi = loading || (subscription?.products.some(p => p.name === OpenframeProduct.AI_ASSISTANCE) ?? false);

  const activeDevices = subscription?.usage?.activeDevices ?? 0;
  const inactiveDevices = subscription?.usage?.inactiveDevices ?? 0;
  // AI is metered consumption — never a bought balance, and no locally-derived
  // free allowance either (those figures are to come from the backend). With
  // nothing to measure against, the card shows the bare count and no ring.
  const aiTokensUsed = Number(subscription?.usage?.aiTokensUsed ?? 0);

  // A product billed per use has no committed limit to compare against, so it
  // shows the bare count — and never a warning, since there is nothing to exceed.
  const devicePerUse = device?.isPayg ?? false;
  const deviceLimit = device?.allocation ?? 0;
  // Against a limit, the count is the devices counted against it — what the
  // billing page's card states too (see `deviceAllocation`).
  const devicesUsed = (deviceLimit > 0 ? device?.usedAgainstLimit : device?.used) ?? 0;
  const devicePct = deviceLimit > 0 ? Math.round((devicesUsed / deviceLimit) * 100) : 0;
  // Only the state that has actually happened. The 90%-of-limit "approaching"
  // tier is gone here for the same reason as on the billing page: being near a
  // limit costs nothing, and a banner that fires before anything changed is one
  // users learn to scroll past.
  const deviceOverLimit = device?.overLimit ?? false;

  const showDeviceLimit = loading || (!devicePerUse && deviceLimit > 0);
  const showLimits = showDeviceLimit;

  return (
    <PageLayout title={PAGE_TITLE} className={PAGE_CLASS} backButton={{ label: 'Back', onClick: handleBack }}>
      <div
        className={cn(
          'grid gap-[var(--spacing-system-m)]',
          hasAi ? 'grid-cols-1 content-md:grid-cols-2' : 'grid-cols-1',
        )}
      >
        <DashboardInfoCard
          loading={loading}
          title="Device Usage"
          value={devicesUsed}
          percentage={devicePerUse ? undefined : devicePct}
          progressVariant={deviceOverLimit ? 'warning' : 'success'}
          showProgress={showDeviceLimit}
          progressOverflow="wrap"
        />
        {hasAi && <DashboardInfoCard loading={loading} title="AI Usage" value={aiTokensUsed} />}
      </div>

      {/* Only a workspace over its limit has it: a warning, so it sits under the figures it explains. */}
      {deviceOverLimit && (
        <div
          data-loading-optional
          className="flex items-start gap-[var(--spacing-system-m)] rounded-md border border-ods-warning bg-ods-card p-[var(--spacing-system-m)]"
        >
          <AlertTriangleIcon className="size-6 shrink-0 text-ods-warning" />
          <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
            <p className="font-bold text-ods-text-primary text-h3">You're over your device limit</p>
            <p className="text-ods-text-secondary text-h4">
              Your workspace administrator can raise the limit for your team.
            </p>
          </div>
        </div>
      )}

      <div
        className={cn(
          'grid grid-cols-1 items-stretch gap-[var(--spacing-system-l)]',
          showLimits && 'content-md:grid-cols-2',
        )}
      >
        <SectionBlock title="Usage Overview">
          <BillingRow label="Active devices" value={formatCount(activeDevices)} />
          <BillingRow label="Inactive devices" value={formatCount(inactiveDevices)} />
        </SectionBlock>
        {showLimits && (
          <SectionBlock title="Workspace Limits">
            {showDeviceLimit && <BillingRow label="Devices included" value={formatCount(deviceLimit)} />}
          </SectionBlock>
        )}
      </div>
    </PageLayout>
  );
}
