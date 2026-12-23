'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { formatShortCurrency } from '@/lib/format-currency';
import { formatMonthDay } from '@/lib/format-date';
import { formatCompactCount, formatCount } from '@/lib/format-number';
import { pluralize } from '@/lib/pluralize';
import type { PlanCheckout } from './use-plan-checkout';

/**
 * What the selection costs: the charge of this checkout, then the next monthly bill and what goes into it. Every
 * amount is `checkoutSummary`'s, and the pay button names the same "Today".
 */
export function PaymentSummary({ form }: { form: PlanCheckout }) {
  const loading = useLoadingScope() || form.loading;
  const { plan, summary, credit } = form;
  const { catalog, quantity } = plan;
  const firstBilled = formatMonthDay(form.firstBillingDate);
  const freeTokens = formatCompactCount(form.freeTokens);
  const monthlyRate = catalog.paygUnitPrice == null ? null : `${formatShortCurrency(catalog.paygUnitPrice)} each`;
  const annual = plan.mode === 'ANNUAL';
  const fleet = form.fleetSize ?? 0;

  const creditLine = form.showAi && (
    <SummaryLine
      label={
        !credit.usd || credit.tokens == null ? 'AI credit' : `AI credit, ${formatCompactCount(credit.tokens)} tokens`
      }
      value={loading ? null : formatShortCurrency(credit.usd)}
    />
  );
  const nextAmount =
    summary && `${summary.nextBillKind === 'about' ? 'About' : 'From'} ${formatShortCurrency(summary.nextBillUsd)}`;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <SummaryBlock title="Today" amount={summary && formatShortCurrency(summary.todayUsd)}>
        {annual ? (
          <>
            {catalog.annualUnitPrice != null && (
              <SummaryLine
                label={`${pluralize(quantity, 'device')} × ${formatShortCurrency(catalog.annualUnitPrice)} × 12 months`}
                value={formatShortCurrency(summary?.devicesTodayUsd ?? 0)}
              />
            )}
            {creditLine}
          </>
        ) : (
          <>
            {creditLine}
            <SummaryLine label={`Devices, first billed ${firstBilled}`} value={formatShortCurrency(0)} />
          </>
        )}
      </SummaryBlock>

      <div className="border-t border-ods-border" />

      <SummaryBlock title={annual ? 'Then every month' : `Renews ${firstBilled}`} amount={nextAmount}>
        {annual ? (
          monthlyRate && (
            <SummaryLine
              label="Extra devices"
              value={`${summary?.extraDevices ? `${formatCount(summary.extraDevices)} now, ` : ''}${monthlyRate} a month`}
            />
          )
        ) : (
          <SummaryLine
            label="Devices"
            value={
              loading || catalog.paygUnitPrice == null
                ? null
                : fleet > catalog.minDevices
                  ? `${formatCount(fleet)} now, ${monthlyRate}`
                  : `${formatCount(catalog.minDevices)} for ${formatShortCurrency(catalog.minDevices * catalog.paygUnitPrice)}, then ${monthlyRate}`
            }
          />
        )}
        {form.showAi && (
          <SummaryLine label="AI tokens" value={`${freeTokens} free, then ${annual ? 'credit' : 'your credit'}`} />
        )}
      </SummaryBlock>

      <p className="text-ods-text-secondary text-h6">
        {annual
          ? `Your ${pluralize(quantity, 'device')} ${quantity === 1 ? 'is' : 'are'} paid for the year.`
          : 'Pay as you go, billed for what you used.'}
      </p>
    </div>
  );
}

/** A bar has no text baseline: lined up on one, it would make its row taller than the figure it stands for. */
const LINE = 'flex justify-between gap-[var(--spacing-system-mf)]';

function SummaryBlock({
  title,
  amount,
  children,
}: {
  title: string;
  /** `null` while it is read. */
  amount: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
      <div className={cn(LINE, amount == null ? 'items-center' : 'items-baseline', 'text-ods-text-primary text-h3')}>
        <p>{title}</p>
        {amount == null ? <LoadingLine type="h3" className="w-20" /> : <p className="shrink-0">{amount}</p>}
      </div>
      {children}
    </div>
  );
}

function SummaryLine({ label, value }: { label: string; value: string | null }) {
  return (
    <div className={cn(LINE, value == null ? 'items-center' : 'items-baseline', 'text-ods-text-secondary text-h6')}>
      <p className="min-w-0">{label}</p>
      {value == null ? <LoadingLine type="h6" className="w-32" /> : <p className="text-right">{value}</p>}
    </div>
  );
}
