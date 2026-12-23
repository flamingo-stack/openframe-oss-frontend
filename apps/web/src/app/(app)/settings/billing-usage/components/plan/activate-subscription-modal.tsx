'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ModalV2Content, ModalV2Footer, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type { activateSubscriptionModal_query$key } from '@/__generated__/activateSubscriptionModal_query.graphql';
import type { activateSubscriptionModalQuery as ActivateSubscriptionModalQueryType } from '@/__generated__/activateSubscriptionModalQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { PaywallDescription } from '@/app/components/subscription-lock/paywall-header';
import {
  getPaywallCopy,
  type PaywallCopy,
  PLANS_UNAVAILABLE_COPY,
} from '@/app/components/subscription-lock/subscription-lock-copy';
import type { SubscriptionStatus } from '@/generated/schema-enums';
import { usePaywallOpened } from './paywall-analytics';
import type { PaywallView } from './paywall-pay-block';
import { PaywallPayButton } from './paywall-pay-button';
import { PlanCheckoutBody } from './plan-checkout-body';
import { usePlanCheckout } from './use-plan-checkout';

const activateSubscriptionModalQuery = graphql`
  query activateSubscriptionModalQuery {
    ...activateSubscriptionModal_query
  }
`;

/** The same data as the lock screen's paywall. */
const activateSubscriptionBodyFragment = graphql`
  fragment activateSubscriptionModal_query on Query {
    ...usePlanCheckout_query
  }
`;

interface ActivateSubscriptionModalProps {
  isOpen: boolean;
  /** Names the heading — an active trial, or a subscription that ended. */
  status: SubscriptionStatus;
  onClose: () => void;
}

/**
 * Starting the subscription before the trial runs out — the paywall, in a modal.
 *
 * The same form as the lock screen (`SubscriptionSettingsView`): the device
 * plan, the AI credit, and one button that opens Stripe Checkout with the whole
 * plan. Nothing here is a different purchase; it is the
 * same one, made early. Over its own query, run only once the modal opens — the
 * billing page has no reason to hold the catalog's prices until then.
 *
 * The checkout leaves for Stripe in a new tab and never reports back to this
 * component, so the modal stays as it was; the user closes it, and the page's
 * next fetch reads the subscription Stripe activated.
 */
export function ActivateSubscriptionModal({ isOpen, status, onClose }: ActivateSubscriptionModalProps) {
  // Nothing mounts — and no query runs — until the modal is actually opened.
  if (!isOpen) return null;

  const copy = getPaywallCopy(status);

  return (
    <SimpleModal isOpen onClose={onClose} title={copy.title} className="md:max-w-[1040px]">
      {/* A failed catalog stays inside the modal. Unbounded, the throw would
          reach the page's boundary and replace the whole of Billing & Usage
          with an error over a dialog that could simply be closed. */}
      <ContentErrorBoundary
        label="ActivateSubscription"
        fallback={() => (
          <ModalV2Content className="flex flex-col gap-[var(--spacing-system-xs)]">
            <p className="font-bold text-ods-text-primary text-h3">{PLANS_UNAVAILABLE_COPY.title}</p>
            <p className="text-ods-text-secondary text-h4">{PLANS_UNAVAILABLE_COPY.description}</p>
          </ModalV2Content>
        )}
      >
        <ActivateSubscriptionContent copy={copy} status={status} />
      </ContentErrorBoundary>
    </SimpleModal>
  );
}

interface PaywallHeadProps {
  copy: PaywallCopy;
  status: SubscriptionStatus;
}

/** The modal's body over the catalog, with its own boundary: in its scope the reader draws its own loading form, its
 * scrolling content and its footer the modal's own children as once read (`contents`). */
function ActivateSubscriptionContent({ copy, status }: PaywallHeadProps) {
  return (
    <LoadingSuspense label="Loading plans" className="contents">
      <ActivateSubscriptionReader copy={copy} status={status} />
    </LoadingSuspense>
  );
}

function ActivateSubscriptionReader({ copy, status }: PaywallHeadProps) {
  // In a loading scope (its boundary's fallback) it draws the body with no catalog and runs no read.
  if (useLoadingScope()) return <ActivateSubscriptionBody copy={copy} status={status} query={null} />;
  return <ActivateSubscriptionLive copy={copy} status={status} />;
}

function ActivateSubscriptionLive({ copy, status }: PaywallHeadProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<ActivateSubscriptionModalQueryType>(
    activateSubscriptionModalQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return <ActivateSubscriptionBody copy={copy} status={status} query={data} />;
}

interface ActivateSubscriptionBodyProps extends PaywallHeadProps {
  /** `null` while the catalog is on its way — every slot below handles that itself. */
  query: activateSubscriptionModal_query$key | null;
}

/** Content and footer both, so the footer's button sends the form the content fills in. */
function ActivateSubscriptionBody({ copy, status, query }: ActivateSubscriptionBodyProps) {
  const data = useFragment(activateSubscriptionBodyFragment, query) ?? null;
  const form = usePlanCheckout(data);
  const [view, setView] = useState<PaywallView>('pay');
  const source = { surface: 'modal', subscription_status: status } as const;
  usePaywallOpened(source, !form.loading);

  return (
    <>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <PaywallDescription copy={copy} deviceCount={form.fleetSize} loading={form.loading} />
        <PlanCheckoutBody form={form} source={source} note={copy.checkoutNote} view={view} onViewChange={setView} />
      </ModalV2Content>
      {view !== 'question' && (
        <ModalV2Footer className="md:hidden">
          <PaywallPayButton form={form} source={source} className="w-full" />
        </ModalV2Footer>
      )}
    </>
  );
}
