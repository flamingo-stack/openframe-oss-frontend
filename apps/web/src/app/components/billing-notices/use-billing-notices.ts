'use client';

import { useEffect } from 'react';
import { fetchQuery, graphql, readInlineData, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { useBillingNotices_notice$key } from '@/__generated__/useBillingNotices_notice.graphql';
import type { useBillingNoticesQuery as UseBillingNoticesQueryType } from '@/__generated__/useBillingNoticesQuery.graphql';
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
 */
const useBillingNoticesQuery = graphql`
  query useBillingNoticesQuery {
    billingNotices {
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

/** A return within this long of the last read asks nothing: focus and visibility both fire on a tab switch. */
const REREAD_GAP_MS = 5_000;

/**
 * Reads the notices again when the tab comes back into view or the window regains focus. An invoice paid on
 * Stripe's page (opened from the declined-payment bar) clears its bar there, and a charge declined while the app
 * sat in the background raises one, without a reload; the answer lands in the store, so every reader follows.
 * Not a poll: nothing is asked while the tab stays in front, and nothing while the session is paused.
 */
function useRereadOnReturn() {
  const environment = useRelayEnvironment();
  useEffect(() => {
    let lastRead = Date.now();
    const reread = () => {
      if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
      if (Date.now() - lastRead < REREAD_GAP_MS) return;
      lastRead = Date.now();
      // A failed read leaves the notices as they are; the next return asks again.
      fetchQuery<UseBillingNoticesQueryType>(
        environment,
        useBillingNoticesQuery,
        {},
        {
          fetchPolicy: 'network-only',
          networkCacheConfig: NOTICES_CACHE_CONFIG,
        },
      ).subscribe({ error: () => undefined });
    };
    document.addEventListener('visibilitychange', reread);
    window.addEventListener('focus', reread);
    return () => {
      document.removeEventListener('visibilitychange', reread);
      window.removeEventListener('focus', reread);
    };
  }, [environment]);
}

/**
 * Suspends. Skips the subscription gate (see `NOTICES_CACHE_CONFIG`), and reads again when the user comes back to
 * the tab (`useRereadOnReturn`).
 */
export function useBillingNotices(): BillingNotice[] {
  const data = useLazyLoadQuery<UseBillingNoticesQueryType>(
    useBillingNoticesQuery,
    {},
    { fetchPolicy: 'store-and-network', networkCacheConfig: NOTICES_CACHE_CONFIG },
  );
  useRereadOnReturn();
  return data.billingNotices.map(toBillingNotice).filter(notice => notice != null);
}

/**
 * The notice of this type, if it holds. The backend sends at most one per type, except PAYMENT_FAILED: one per
 * declined invoice, the newest failure first, so this is the newest one.
 */
export function findNotice(notices: readonly BillingNotice[], type: BillingNoticeType): BillingNotice | null {
  return notices.find(notice => notice.type === type) ?? null;
}
