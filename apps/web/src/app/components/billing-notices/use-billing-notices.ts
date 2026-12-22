'use client';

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
 * backend refuses it (`FORBIDDEN`), and a refused query throws into the reader's boundary, which on /setup and the lock
 * screens is the page's. For them the list is empty: no billing info, never an error.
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

/** A notice of a type this build does not know draws nothing, so it is left out here. */
function toBillingNotice(ref: useBillingNotices_notice$key): BillingNotice | null {
  const notice = readInlineData(billingNoticeFragment, ref);
  if (!isKnown(BillingNoticeType, notice.type)) return null;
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
 * Asks the network for the notices again; the answer lands in the store, so every reader follows. Relay sends one
 * request for readers asking at once. Nothing while the session is paused; a failed read leaves the notices as they are.
 */
function rereadBillingNotices(environment: Environment): void {
  if (!sessionPollsAllowed()) return;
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
 * Suspends. Skips the subscription gate (see `NOTICES_CACHE_CONFIG`). Read again when the user comes back to the tab:
 * an invoice paid on Stripe's page (opened from the declined-payment bar) clears its bar, and a charge declined
 * while the app sat in the background raises one, without a reload. Not with a `fetchKey`: a failed refetch would
 * throw into the readers' boundary and take every billing bar down until the next load.
 */
export function useBillingNotices(): BillingNotice[] {
  const environment = useRelayEnvironment();
  // Not yet answered reads as not allowed: nothing is asked until it is, and the notices land when they are.
  const allowed = useBillingAccessGate() === 'allowed';
  const data = useLazyLoadQuery<UseBillingNoticesQueryType>(
    useBillingNoticesQuery,
    { withNotices: allowed },
    // Without access nothing is sent: the store answers, with the field left out.
    { fetchPolicy: allowed ? 'store-and-network' : 'store-only', networkCacheConfig: NOTICES_CACHE_CONFIG },
  );
  useOnTabReturn(() => {
    if (allowed) rereadBillingNotices(environment);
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
