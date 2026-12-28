'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type { subscriptionSettingsView_query$key } from '@/__generated__/subscriptionSettingsView_query.graphql';
import type { subscriptionSettingsViewQuery as SubscriptionSettingsViewQueryType } from '@/__generated__/subscriptionSettingsViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { OutstandingInvoicesNotice } from '@/app/components/subscription-lock/outstanding-invoices-notice';
import { PaywallSubtitle, PaywallTitle } from '@/app/components/subscription-lock/paywall-header';
import { useSubscriptionLock } from '@/app/components/subscription-lock/subscription-guard';
import {
  getPaywallCopy,
  type PaywallCopy,
  PLANS_UNAVAILABLE_COPY,
} from '@/app/components/subscription-lock/subscription-lock-copy';
import { WorkspaceInactiveScreen } from '@/app/components/subscription-lock/workspace-inactive-screen';
import { usePaywallOpened } from './paywall-analytics';
import type { PaywallView } from './paywall-pay-block';
import { PaywallPayButton } from './paywall-pay-button';
import { PlanCheckoutBody } from './plan-checkout-body';
import { usePlanCheckout } from './use-plan-checkout';

const subscriptionSettingsViewQuery = graphql`
  query subscriptionSettingsViewQuery {
    ...subscriptionSettingsView_query
  }
`;

/**
 * Billing data ONLY — the form's fragment and the outstanding invoices'
 * (see each). Nothing here is app data a locked workspace would have
 * refused.
 *
 * On the root type rather than in the query, so the body below is typed by
 * what it reads and not by whichever query feeds it: the billing page's
 * Activate Subscription modal draws the same form from a query of its own.
 */
const paywallBodyFragment = graphql`
  fragment subscriptionSettingsView_query on Query {
    ...usePlanCheckout_query
    ...outstandingInvoicesNotice_query
  }
`;

const PAGE_CLASS_NAME = 'px-[var(--spacing-system-l)] pb-28 md:pb-[var(--spacing-system-l)]';

/**
 * The paywall.
 *
 * There is no skeleton component beside this one: the page renders ITSELF while
 * the catalog loads. `PaywallBody` is the single layout, and it draws the same
 * heading, plans and summary whether or not the data has landed — with a `null`
 * query each figure is a bar in its own line.
 * A parallel skeleton file is what this page used to have, and it drifted from
 * the real thing every time either was touched.
 *
 * The form itself — the choices, what the button sends — is `usePlanCheckout`,
 * shared with the billing page's Activate Subscription modal. This file is the
 * page around it, and the query that feeds it.
 */
export function SubscriptionSettingsView({ loading = false }: { loading?: boolean }) {
  const { status } = useSubscriptionLock();
  // Resolved here rather than carried on the context, so the plan-lock wording
  // lives only in the modules that render plans (see subscription-lock-copy.ts).
  const copy = getPaywallCopy(status);

  return (
    <PageLayout className={PAGE_CLASS_NAME} showHeader={false}>
      {/* This screen is what a locked workspace gets INSTEAD of the app, so a throw
          here has nowhere to land but the root — where it replaces the lock with
          Next's generic failure page and the user is left with no way out at all.
          A refused or failed catalog query degrades to the same screen the
          payment-free builds show: it needs no data, and it still offers a
          re-check and a sign-out.

          The outer boundary only gives each visit its own key (`useRetryKey`).
          The plain one inside is what catches: `ContentErrorBoundary` retries on
          its own when the network comes back, which would close a dialog opened
          from that screen. */}
      <ContentErrorBoundary label="Paywall">
        <ErrorBoundary fallback={<WorkspaceInactiveScreen {...PLANS_UNAVAILABLE_COPY} />}>
          {/* Above the boundary: its exits keep working, and their dialogs stay open, through every wait below. */}
          <PaywallTitle copy={copy} />
          {/* One body for every wait: the page's gates (feature flag, role: `loading`) and the catalog query. */}
          <SubscriptionSettingsContent copy={copy} loading={loading} />
        </ErrorBoundary>
      </ContentErrorBoundary>
    </PageLayout>
  );
}

/** The paywall's body over the catalog, with its own boundary: in its scope the reader draws its own loading form, its
 * parts the page's own children as once read (`contents`). */
function SubscriptionSettingsContent({ copy, loading }: { copy: PaywallCopy; loading: boolean }) {
  return (
    <LoadingSuspense gated={loading} label="Loading plans" className="contents">
      <SubscriptionSettingsReader copy={copy} />
    </LoadingSuspense>
  );
}

function SubscriptionSettingsReader({ copy }: { copy: PaywallCopy }) {
  // In a loading scope (its boundary's fallback, or the page's gates) it draws the body with no catalog and runs no read.
  if (useLoadingScope()) return <PaywallBody copy={copy} query={null} />;
  return <SubscriptionSettingsLive copy={copy} />;
}

function SubscriptionSettingsLive({ copy }: { copy: PaywallCopy }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SubscriptionSettingsViewQueryType>(
    subscriptionSettingsViewQuery,
    {},
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      // This IS the lock screen's data. Gating it behind the subscription gate
      // would park the paywall on the very state it exists to get the user out of.
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );
  return <PaywallBody copy={copy} query={data} />;
}

interface PaywallBodyProps {
  copy: PaywallCopy;
  /** `null` while the catalog is on its way — every slot below handles that itself. */
  query: subscriptionSettingsView_query$key | null;
}

/**
 * Only ever a checkout: the lock shows this screen for a trial that has ended and a cancelled subscription. Debt has
 * its own screen, and a running plan is changed on the billing page.
 */
function PaywallBody({ copy, query }: PaywallBodyProps) {
  const data = useFragment(paywallBodyFragment, query) ?? null;
  const { status } = useSubscriptionLock();
  const form = usePlanCheckout(data);
  const [view, setView] = useState<PaywallView>('pay');
  const source = { surface: 'lock_screen', subscription_status: status } as const;
  usePaywallOpened(source, !form.loading);

  return (
    <>
      <PaywallSubtitle copy={copy} deviceCount={form.fleetSize} loading={form.loading} />

      {/* What a cancelled subscription still owes: the paywall is the one screen the tenant can reach. */}
      <OutstandingInvoicesNotice query={data} />

      <PlanCheckoutBody form={form} source={source} note={copy.checkoutNote} view={view} onViewChange={setView} />

      {/* Fixed (not sticky) so the bar always pins to the bottom of the viewport,
          even when the page is shorter than the screen — sticky only engages while
          scrolling, leaving the bar stranded mid-page on short content. The room
          it needs is reserved by this page's own `pb-28` below `md` rather than by
          `<main>`: the shell's bottom padding is per-route (`getMainClassNameOverride`
          gives `/settings` and `/tickets` `pb-0`), and as a lock screen this renders
          under whatever route the user was on. Its own reservation is the only one
          that holds on all of them. */}
      {view !== 'question' && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex border-t border-ods-border bg-ods-card p-[var(--spacing-system-l)] md:hidden">
          <PaywallPayButton form={form} source={source} className="w-full" />
        </div>
      )}
    </>
  );
}
