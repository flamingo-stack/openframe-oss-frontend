'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatCurrency, formatShortCurrency, formatWholeCurrency } from '@/lib/format-currency';
import { formatCompactCount } from '@/lib/format-number';
import { AiTopUpFields, type TopUpWording } from '../ai-balance/ai-top-up-fields';
import { AutoTopUpCheckbox } from '../ai-balance/auto-top-up-checkbox';
import { FALLBACK_MIN_TOP_UP_USD } from '../ai-balance/auto-top-up-status';
import { ModelTokenRatesPopover } from '../ai-balance/model-token-rates';
import type { PlanCheckout } from './use-plan-checkout';

const MINIMUM = formatWholeCurrency(FALLBACK_MIN_TOP_UP_USD);

const CREDIT_WORDING: TopUpWording = {
  noneTitle: 'None',
  noneSubtitle: 'Add later',
  customSubtitle: 'Your amount',
  customField: `Amount in USD, ${MINIMUM} or more`,
};

const AUTO_TOP_UP_OFF = 'Off. If your credit runs out, AI pauses and nothing is charged.';

/** The credit runs low, not out: the backend refills at a fifth of the amount. */
const autoTopUpOn = (usd: number) =>
  `On. We add ${usd > 0 ? formatShortCurrency(usd) : 'this amount'} each time your credit runs low.`;

/**
 * The AI credit on the paywall: what the plan gives away, the credit bought with it, and whether it repeats. It is
 * charged on the checkout's own invoice (`CheckoutInput.tokenAmountUsd`, `autoTopUpEnabled`), so nothing here is
 * sent on its own.
 */
export function AiCreditSection({ form }: { form: PlanCheckout }) {
  const loading = useLoadingScope() || form.loading;
  const { credit, purchasedBalance } = form;
  const freeTokens = (
    <span className="font-bold text-ods-text-primary">
      {formatCompactCount(form.freeTokens)} free AI tokens every month
    </span>
  );

  return (
    <section aria-labelledby="ai-credit-title" className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <div className="flex items-start justify-between gap-[var(--spacing-system-mf)]">
          <h2 id="ai-credit-title" className="text-ods-text-primary text-h3">
            {credit.optional ? 'Add AI credit (optional)' : `Add ${MINIMUM} or more of AI credit to activate`}
          </h2>
          {/* What a token costs on each model. */}
          <ModelTokenRatesPopover />
        </div>
        {/* Needs no catalog, so it is there from the first frame and holds the tiles in place. */}
        <p className="text-ods-text-secondary text-h6">
          {credit.optional ? (
            <>You get {freeTokens}. Add credit now or later for when those run out.</>
          ) : (
            <>
              This payment unlocks your account. You also get {freeTokens}, and your credit is only used when those run
              out.
            </>
          )}
        </p>
        {!loading && purchasedBalance && (
          <p data-loading-optional className="text-ods-text-secondary text-h6">
            You still have{' '}
            <span className="font-bold text-ods-text-primary">
              {formatCompactCount(purchasedBalance.tokens)} purchased tokens
            </span>{' '}
            ({formatCurrency(purchasedBalance.usd)}) on your balance.
          </p>
        )}
      </div>

      <AiTopUpFields
        topUp={credit.topUp}
        wording={CREDIT_WORDING}
        tilesClassName="grid-cols-2 content-lg:grid-cols-4"
        // The field says it is too small once it is left, not while the first digit is typed.
        onCustomBlur={credit.topUp.validate}
        disabled={loading}
        loading={loading}
      />

      {/* Hidden, not disabled: with no credit there is nothing to repeat. */}
      {form.canAutoTopUp && (
        <AutoTopUpCheckbox
          label="Auto top-up"
          description={form.autoTopUp ? autoTopUpOn(credit.usd) : AUTO_TOP_UP_OFF}
          checked={form.autoTopUp}
          onCheckedChange={form.setAutoTopUp}
          disabled={loading}
        />
      )}
    </section>
  );
}
