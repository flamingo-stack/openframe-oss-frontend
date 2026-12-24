'use client';

import { LoadingRegion } from '@flamingo-stack/openframe-frontend-core/components';
import { AiCreditSection } from './ai-credit-section';
import { PaymentSummary } from './payment-summary';
import { trackPaywall } from './paywall-analytics';
import { PaywallPayBlock, type PaywallPayBlockProps } from './paywall-pay-block';
import { PaywallQuestion } from './paywall-question';
import { PlanOptions } from './plan-options';

/**
 * The paywall: the plan and the AI credit, beside what they cost and the button that pays it.
 *
 * The lock screen and the Activate Subscription modal draw exactly this and differ only in the frame around it.
 * The summary keeps its own column down to `content-sm`: the shell's sidebars leave a laptop's page 690 to 800px. On a
 * phone it is one column, long enough to push the button out of sight, so each frame pins a second
 * `PaywallPayButton` to its bottom below `md` (hidden while the question is open: it takes the button's place).
 */
export function PlanCheckoutBody({ form, source, note, view, onViewChange }: PaywallPayBlockProps) {
  return (
    // The one announcement for the form's figures; each value that waits inside is busy without a status of its own.
    <LoadingRegion
      label="Loading plans"
      announce={form.loading}
      className="grid grid-cols-1 items-start gap-[var(--spacing-system-l)] content-sm:grid-cols-[minmax(0,1fr)_280px] content-md:grid-cols-[minmax(0,1fr)_320px] content-lg:grid-cols-[minmax(0,1fr)_380px]"
    >
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-l)]">
        <PlanOptions plan={form.plan} fleetSize={form.fleetSize} loading={form.loading} />
        {form.showAi && <AiCreditSection form={form} />}
        <section aria-labelledby="included-title" className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <h2 id="included-title" className="text-ods-text-primary text-h3">
            Included in every plan
          </h2>
          <p className="text-ods-text-secondary text-h6">
            No charge per technician.{form.showAi && ' Our AI assistants, Mingo and Fae, are included.'}
          </p>
        </section>
      </div>

      <section
        aria-labelledby="payment-title"
        className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)] content-sm:sticky content-sm:top-[var(--spacing-system-l)]"
      >
        <h2 id="payment-title" className="text-ods-text-secondary text-h5">
          What you'll pay
        </h2>
        <PaymentSummary form={form} />
        {view === 'question' ? (
          <PaywallQuestion
            onBack={() => onViewChange('returned')}
            onSent={() => {
              trackPaywall('FEEDBACK_SENT', source, form);
              onViewChange('sent');
            }}
          />
        ) : (
          <PaywallPayBlock form={form} source={source} note={note} view={view} onViewChange={onViewChange} />
        )}
      </section>
    </LoadingRegion>
  );
}
