'use client';

import { executeNewTabNavigation } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AlertTriangleIcon, ExternalLinkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { AnnouncementBarView, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { BillingNoticePaymentFor } from '@/generated/schema-enums';
import { formatCurrency } from '@/lib/format-currency';
import { formatDate } from '@/lib/format-date';
import type { BillingNotice } from './use-billing-notices';

/** What the declined-payment bar shows: the PAYMENT_FAILED notice's fields, as its reader types them. */
export type PaymentFailedNotice = Pick<BillingNotice, 'amountDue' | 'failedAt' | 'paymentUrl' | 'paymentFor'>;

/** What stops working unless the declined invoice is paid: the plan keeps OpenFrame running, tokens the agents. */
const PAYMENT_FAILED_STAKE: Record<BillingNoticePaymentFor, string> = {
  [BillingNoticePaymentFor.PLAN]: 'OpenFrame',
  [BillingNoticePaymentFor.AI_TOKENS]: 'your AI agents',
};

/** The declined payment, as the bar states it; a part the notice leaves out is left out of the sentence. */
function paymentFailedTitle({ amountDue, failedAt, paymentFor }: PaymentFailedNotice): string {
  const amount = amountDue != null ? ` of ${formatCurrency(amountDue)}` : '';
  const date = failedAt != null ? ` on ${formatDate(failedAt)}` : '';
  // A value this build does not know: the plan's wording, the wider of the two.
  const stake = PAYMENT_FAILED_STAKE[paymentFor ?? BillingNoticePaymentFor.PLAN];
  return `Your payment${amount} was declined${date}. Pay the invoice to keep ${stake} working.`;
}

interface PaymentFailedBarProps {
  notice: PaymentFailedNotice;
  /** Where to go when the notice carries no payment page: Billing & Usage, which lists the invoice. */
  onOpenBilling: () => void;
}

/**
 * A card payment was declined and its invoice is still open — the backend's PAYMENT_FAILED notice. Stripe retries
 * the charge for about a week, and until then only its email says so, which spam filters often catch. Past that the
 * subscription goes past due and the overdue lock screen takes over (the backend stops sending this notice for a
 * plan invoice then); a token purchase keeps it until the invoice is settled.
 *
 * Not dismissible, like the AI bar: something is breaking unless the invoice is paid. It goes when the invoice is
 * paid, voided or written off. **Pay Invoice** opens Stripe's page for the invoice in a new tab, the row tap (the
 * narrow bar's target) the same way the lib opens one; the notices are read again when the user comes back to the
 * tab (`useBillingNotices`), so the bar leaves once the payment is in.
 */
export function PaymentFailedBar({ notice, onOpenBilling }: PaymentFailedBarProps) {
  const { paymentUrl } = notice;
  const pay = () => {
    if (paymentUrl) executeNewTabNavigation({ runtime: null, href: paymentUrl });
    else onOpenBilling();
  };

  return (
    <AnnouncementBarView
      className="app-top-bar shrink-0 bg-ods-warning text-ods-text-on-accent md:min-h-12"
      contentClassName="cursor-pointer md:cursor-default"
      onContentClick={pay}
      startAdornment={<AlertTriangleIcon className="size-[var(--icon-size-icon-size)] shrink-0" />}
      title={paymentFailedTitle(notice)}
      actionBlock={
        paymentUrl ? (
          <Button
            variant="outline"
            size="small"
            href={paymentUrl}
            openInNewTab
            rightIcon={<ExternalLinkIcon className="size-4" />}
          >
            Pay Invoice
          </Button>
        ) : (
          <Button variant="outline" size="small" onClick={onOpenBilling}>
            Pay Invoice
          </Button>
        )
      }
    />
  );
}
