'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { ModalV2Content, ModalV2Footer, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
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
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { SubscriptionStatus } from '@/generated/schema-enums';
import { BillingCountryFooterField } from './billing-country-footer-field';
import { PlanCheckoutCards } from './plan-checkout-cards';
import { PlanTotalSummary } from './plan-total-summary';
import { SubscriptionSubmitButton } from './subscription-submit-button';
import { usePlanCheckout } from './use-plan-checkout';

const activateSubscriptionModalQuery = graphql`
  query activateSubscriptionModalQuery {
    ...activateSubscriptionModal_query
  }
`;

/** The same data as the lock screen's paywall: the form's fragment and the cards'. */
const activateSubscriptionBodyFragment = graphql`
  fragment activateSubscriptionModal_query on Query {
    ...usePlanCheckout_query
    ...planCheckoutCards_query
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
 * plan, the first AI top-up, and one "Proceed to Payment" that opens Stripe
 * Checkout with the whole plan. Nothing here is a different purchase; it is the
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
        <ActivateSubscriptionContent copy={copy} />
      </ContentErrorBoundary>
    </SimpleModal>
  );
}

/** The modal's body over the catalog, with its own boundary: in its scope the reader draws its own loading form, its
 * scrolling content and its footer the modal's own children as once read (`contents`). */
function ActivateSubscriptionContent({ copy }: { copy: PaywallCopy }) {
  return (
    <LoadingSuspense label="Loading plans" className="contents">
      <ActivateSubscriptionReader copy={copy} />
    </LoadingSuspense>
  );
}

function ActivateSubscriptionReader({ copy }: { copy: PaywallCopy }) {
  // In a loading scope (its boundary's fallback) it draws the body with no catalog and runs no read.
  if (useLoadingScope()) return <ActivateSubscriptionBody copy={copy} query={null} />;
  return <ActivateSubscriptionLive copy={copy} />;
}

function ActivateSubscriptionLive({ copy }: { copy: PaywallCopy }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<ActivateSubscriptionModalQueryType>(
    activateSubscriptionModalQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  return <ActivateSubscriptionBody copy={copy} query={data} />;
}

interface ActivateSubscriptionBodyProps {
  copy: PaywallCopy;
  /** `null` while the catalog is on its way — every slot below handles that itself. */
  query: activateSubscriptionModal_query$key | null;
}

/**
 * Content and footer both, so the footer's total and button read the same
 * form state the cards write — `SimpleModal`'s own footer slot sits outside
 * this boundary and could not.
 */
function ActivateSubscriptionBody({ copy, query }: ActivateSubscriptionBodyProps) {
  const data = useFragment(activateSubscriptionBodyFragment, query) ?? null;
  const form = usePlanCheckout(data);
  // The field joins the footer only once the flag says so; until then the button waits disabled.
  const countryStep = useFeatureFlagGate('billing-country-step');

  return (
    <>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <PaywallDescription copy={copy} deviceCount={form.deviceCount} loading={form.loading} />
        <PlanCheckoutCards query={data} form={form} />
      </ModalV2Content>
      <ModalV2Footer className="flex-col items-stretch gap-[var(--spacing-system-sf)]">
        {/* In the footer, not at the end of the content: the content scrolls and the footer does not, so the
            consequence of the click is on screen whenever the button is. A trial ends the moment it is paid for. */}
        {copy.checkoutNote && (
          <div role="note" className="flex items-center gap-[var(--spacing-system-xsf)]">
            <AlertTriangleIcon className="size-6 shrink-0 text-ods-warning" />
            <p className="text-ods-text-secondary text-h4">{copy.checkoutNote}</p>
          </div>
        )}
        <div className="flex flex-col items-stretch gap-[var(--spacing-system-mf)] sm:flex-row sm:items-center">
          <PlanTotalSummary
            mode={form.deviceUpdates?.mode ?? null}
            total={form.selectionTotal}
            topUpUsd={form.tokenAmountUsd}
            showAiNote={form.showAiCard}
            firstBillingDate={form.paygFirstBillingDate}
            loading={form.loading}
            className="flex-1"
          />
          {/* In the footer beside the button it unlocks, not in the scrolling content: a disabled button with its
              reason scrolled out of view would read as broken. */}
          {countryStep === 'on' && (
            <BillingCountryFooterField
              value={form.billingCountry}
              onChange={form.setBillingCountry}
              prompt={form.billingCountryPrompt}
              disabled={form.loading}
            />
          )}
          <SubscriptionSubmitButton
            needsCheckout
            packageUpdates={form.packageUpdates}
            checkoutProducts={form.checkoutProducts}
            hasInvalidCustom={form.hasInvalidCustom}
            checkout={{
              tokenAmountUsd: form.tokenAmountUsd,
              autoTopUpEnabled: form.autoTopUp,
              validateTopUp: form.topUp.validate,
              billingCountry: form.billingCountry,
              onCountryMissing: form.promptBillingCountry,
            }}
            className="shrink-0"
          />
        </div>
      </ModalV2Footer>
    </>
  );
}
