'use client';

import { useEffect } from 'react';
import { fetchQuery, graphql, readInlineData, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { Environment } from 'relay-runtime';
import type { useBillingNotices_notice$key } from '@/__generated__/useBillingNotices_notice.graphql';
import type { useBillingNoticesQuery as UseBillingNoticesQueryType } from '@/__generated__/useBillingNoticesQuery.graphql';
import { useBillingAccessGate } from '@/app/hooks/use-billing-access-gate';
import { useOnTabReturn } from '@/app/hooks/use-on-tab-return';
import {
  AutoTopUpDisabledReason,
  BillingNoticePaymentFor,
  BillingNoticeSeverity,
  BillingNoticeType,
} from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import { sessionPollsAllowed } from '@/lib/session-poll';

/**
 * The billing notices that hold now, less the dismissed ones — the in-product
 * side of the billing emails, with the same dates and amounts. Empty while the
 * backend's notifications flag is off, so a surface that draws nothing for an
 * empty list looks as it did before the notices existed.
 *
 * Its own query rather than a field on the surfaces' queries: the list is read
 * from another service, and its failure must cost a notice, never the lock
 * screen or the bars it sits beside.
 *
 * Asked only of someone who may see billing (`useBillingAccessGate`, Billing View with roles on): for anyone else the
 * backend refuses it (`FORBIDDEN`). The field is non-null, so a refusal leaves the whole answer `null`, and a reader that
 * fetched it itself would throw into its boundary, which on /setup and the lock screens is the page's. So the readers
 * only ever read the store, and the network is asked through `fetchQuery`, whose failure is dropped: a refusal that
 * still gets through (access taken away while the page was open, before `/me` says so) or any other failed read costs
 * the notices, never the page.
 */
const useBillingNoticesQuery = graphql`
  query useBillingNoticesQuery($withNotices: Boolean!) {
    billingNotices @include(if: $withNotices) {
      ...useBillingNotices_notice
    }
  }
`;

/** No `currency`: `formatCurrency` prints USD, as every other figure in billing does. */
const billingNoticeFragment = graphql`
  fragment useBillingNotices_notice on BillingNotice @inline {
    type
    eventKey
    severity
    amountDue
    suspensionDate
    deletionDate
    trialEndDate
    reason
    failedAt
    paymentUrl
    paymentFor
  }
`;

/** One notice. Fields a type does not use are `null`. */
export interface BillingNotice {
  type: BillingNoticeType;
  /** The event the notice is about; passed back to dismiss it. */
  eventKey: string;
  severity: BillingNoticeSeverity;
  /** PAYMENT_OVERDUE: the total overdue; PAYMENT_FAILED: what remains due on the invoice. In dollars. */
  amountDue: number | null;
  /** PAYMENT_OVERDUE. */
  suspensionDate: Instant | null;
  /** ACCOUNT_SUSPENDED. */
  deletionDate: Instant | null;
  /** TRIAL_ENDING. */
  trialEndDate: Instant | null;
  /** AUTO_TOP_UP_DISABLED; `null` for a reason this build does not know. */
  reason: AutoTopUpDisabledReason | null;
  /** PAYMENT_FAILED: when the card was last declined. */
  failedAt: Instant | null;
  /** PAYMENT_FAILED: the Stripe page where the invoice is paid. */
  paymentUrl: string | null;
  /** PAYMENT_FAILED: the plan or AI tokens; `null` for a value this build does not know. */
  paymentFor: BillingNoticePaymentFor | null;
}

function isKnown<T extends string>(values: Record<string, T>, value: string | null | undefined): value is T {
  return value != null && Object.hasOwn(values, value);
}

/**
 * A notice of a type this build does not know draws nothing, so it is left out here. So is one the store has dropped
 * (`undefined`, whatever the type says): the list still names it when a reader mounts again after a few pages, and the
 * read that mount sends brings it back (CU-17tkuw6h97f).
 */
function toBillingNotice(ref: useBillingNotices_notice$key | undefined): BillingNotice | null {
  const notice = readInlineData(billingNoticeFragment, ref);
  if (!notice || !isKnown(BillingNoticeType, notice.type)) return null;
  return {
    type: notice.type,
    eventKey: notice.eventKey,
    severity: isKnown(BillingNoticeSeverity, notice.severity) ? notice.severity : BillingNoticeSeverity.WARNING,
    amountDue: notice.amountDue ?? null,
    suspensionDate: notice.suspensionDate ?? null,
    deletionDate: notice.deletionDate ?? null,
    trialEndDate: notice.trialEndDate ?? null,
    reason: isKnown(AutoTopUpDisabledReason, notice.reason) ? notice.reason : null,
    failedAt: notice.failedAt ?? null,
    paymentUrl: notice.paymentUrl ?? null,
    paymentFor: isKnown(BillingNoticePaymentFor, notice.paymentFor) ? notice.paymentFor : null,
  };
}

/** Readable in every subscription state: the overdue and suspended lock screens are where two of the notices go. */
const NOTICES_CACHE_CONFIG = { metadata: { skipSubscriptionGate: true } };

/**
 * Asks the network for the notices; the answer lands in the store, so every reader follows. Relay sends one request for
 * readers asking at once. A failed read leaves the notices as they are and throws nowhere (see the query).
 */
function fetchBillingNotices(environment: Environment): void {
  fetchQuery<UseBillingNoticesQueryType>(
    environment,
    useBillingNoticesQuery,
    { withNotices: true },
    {
      fetchPolicy: 'network-only',
      networkCacheConfig: NOTICES_CACHE_CONFIG,
    },
  ).subscribe({ error: () => undefined });
}

/**
 * Reads the store and never suspends on the network: until the first answer lands, the list is empty, as it is when
 * there is nothing to say. Asked when a reader mounts with access (or gains it), and again when the user comes back to
 * the tab: an invoice paid on Stripe's page (opened from the declined-payment bar) clears its bar, and a charge
 * declined while the app sat in the background raises one, without a reload. Not on the tab return while the session
 * is paused.
 */
export function useBillingNotices(): BillingNotice[] {
  const environment = useRelayEnvironment();
  // Not yet answered reads as not allowed: nothing is asked until it is, and the notices land when they are.
  const allowed = useBillingAccessGate() === 'allowed';
  const data = useLazyLoadQuery<UseBillingNoticesQueryType>(
    useBillingNoticesQuery,
    // Without access the field is left out, so the store answers with nothing missing.
    { withNotices: allowed },
    // Retains the answer for as long as a reader is mounted; the network is `fetchBillingNotices`'s.
    { fetchPolicy: 'store-only', networkCacheConfig: NOTICES_CACHE_CONFIG },
  );
  useEffect(() => {
    if (allowed) fetchBillingNotices(environment);
  }, [allowed, environment]);
  useOnTabReturn(() => {
    if (allowed && sessionPollsAllowed()) fetchBillingNotices(environment);
  });
  return (data.billingNotices ?? []).map(toBillingNotice).filter(notice => notice != null);
}

/**
 * The notice of this type, if it holds. The backend sends at most one per type, except PAYMENT_FAILED: one per
 * declined invoice, the newest failure first, so this is the newest one.
 */
export function findNotice(notices: readonly BillingNotice[], type: BillingNoticeType): BillingNotice | null {
  return notices.find(notice => notice.type === type) ?? null;
}
