'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useId, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { testClockPanelQuery as TestClockPanelQueryType } from '@/__generated__/testClockPanelQuery.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { type BillingMetricType, BillingProvisioningState } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { useBillingProvisioningStatus } from './use-billing-provisioning-status';
import { type SeedTestUsageResult, useSeedTestUsage } from './use-seed-test-usage';
import { useAdvanceTestClock, useResetTestClock } from './use-test-clock';

interface TestClockPanelProps {
  /**
   * Called after the clock moves, so the host page can bump its Relay `fetchKey`.
   * The mutations invalidate the store, but a query that is already mounted still
   * needs a new fetchKey to re-request — same pattern as resume/cancel here.
   */
  onClockChanged: () => void;
}

/**
 * Dev-only panel for driving the tenant's Stripe test clock (virtual billing time)
 * so trials, renewals and invoices can be exercised without waiting for real time.
 *
 * Hidden — and, critically, silent — unless the server-driven `test-clock` feature
 * flag is on. The backend keeps that flag in sync with `openframe.billing.test-clock.enabled`,
 * which strips these fields from the schema when off, so an ungated render would fire
 * requests that fail GraphQL validation on prod. Hidden and silent without Billing Manage too: the backend asks for
 * it even to read the clock.
 *
 * It has its own boundaries: a failed read costs the panel, not the billing page; in a loading scope (the boundary's
 * own, or the billing page drawn while it loads) the reader draws the panel without its query, like every other part of
 * the page.
 */
export function TestClockPanel({ onClockChanged }: TestClockPanelProps) {
  const testClockEnabled = useFeatureFlag('test-clock');
  const manageBilling = usePermissionGate('BILLING_MANAGE');

  if (!testClockEnabled || manageBilling !== 'allowed') return null;

  return (
    <ContentErrorBoundary label="TestClock" message="Couldn't load the test clock.">
      <TestClockPanelBody onClockChanged={onClockChanged} />
    </ContentErrorBoundary>
  );
}

function TestClockPanelBody({ onClockChanged }: TestClockPanelProps) {
  return (
    <LoadingSuspense label="Loading the test clock">
      <TestClockPanelReader onClockChanged={onClockChanged} />
    </LoadingSuspense>
  );
}

function TestClockPanelReader({ onClockChanged }: TestClockPanelProps) {
  // In a loading scope it draws the panel with no clock and runs no read.
  if (useLoadingScope()) return <TestClockPanelView frozenTime={null} onClockChanged={onClockChanged} />;
  return <TestClockPanelContent onClockChanged={onClockChanged} />;
}

const testClockPanelQuery = graphql`
  query testClockPanelQuery {
    testClockTime {
      frozenTime
    }
  }
`;

const PANEL_CLASS =
  'flex flex-col gap-[var(--spacing-system-s)] rounded-md border border-ods-warning bg-ods-card p-[var(--spacing-system-m)]';

/** The panel's header row: fixed copy, the same loaded and loading. */
function TestClockPanelHeader() {
  return (
    <div className="flex items-center gap-[var(--spacing-system-xsf)]">
      <AlertTriangleIcon className="size-6 shrink-0 text-ods-warning" />
      <p className="font-bold text-ods-warning text-h3">Stripe Test Clock</p>
      <span className="rounded-sm bg-ods-warning px-[var(--spacing-system-xxs)] text-ods-bg text-h5">Dev only</span>
    </div>
  );
}

/** The panel's query; everything it draws is `TestClockPanelView`'s. */
function TestClockPanelContent({ onClockChanged }: TestClockPanelProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<TestClockPanelQueryType>(
    testClockPanelQuery,
    {},
    {
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      // On Billing & Usage, which PAST_DUE leaves open while the subscription
      // gate stays shut — see `subscription-gate.ts`. QA resets the clock here.
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );
  return <TestClockPanelView frozenTime={data.testClockTime?.frozenTime ?? null} onClockChanged={onClockChanged} />;
}

interface TestClockPanelViewProps extends TestClockPanelProps {
  /** The clock's virtual time as the query answered it; `null` for real time. Unread in a loading scope. */
  frozenTime: string | null;
}

/**
 * The panel drawn from its query's answer (props only, so it can draw itself while that answer is on its way). In a
 * loading scope the header and the labels are real, the time is a bar, and the controls are drawn inert.
 */
function TestClockPanelView({ frozenTime: queriedFrozenTime, onClockChanged }: TestClockPanelViewProps) {
  const loading = useLoadingScope();
  const daysInputId = useId();
  const hoursInputId = useId();
  const advance = useAdvanceTestClock();
  const reset = useResetTestClock();
  const provisioning = useBillingProvisioningStatus({ enabled: !loading });

  const [daysInput, setDaysInput] = useState('1');
  const [hoursInput, setHoursInput] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  // Mutation responses are the freshest truth for the frozen time, so they win over
  // the initial query result. `undefined` means "nothing committed yet — use the query".
  const [frozenTimeOverride, setFrozenTimeOverride] = useState<string | null | undefined>(undefined);

  const frozenTime = frozenTimeOverride !== undefined ? frozenTimeOverride : queriedFrozenTime;

  // Days and hours add up; either may be blank, but the step must move the clock.
  // An empty field is left out of the mutation rather than sent as 0.
  const days = parseStep(daysInput);
  const hours = parseStep(hoursInput);
  const isStepValid = days !== null && hours !== null && (days ?? 0) + (hours ?? 0) > 0;
  // Inert while the panel loads: there is no clock to move yet.
  const isBusy = loading || advance.isPending || reset.isPending;

  const handleAdvance = () => {
    if (!isStepValid || isBusy) return;
    advance.mutate({ days, hours }, nextFrozenTime => {
      setFrozenTimeOverride(nextFrozenTime);
      onClockChanged();
    });
  };

  const handleReset = () => {
    reset.mutate(() => {
      setFrozenTimeOverride(null);
      setConfirmResetOpen(false);
      onClockChanged();
      // The reset drops the Stripe customer; the schedulers rebuild it over the
      // next minutes, so start watching provisioning again.
      provisioning.restart();
    });
  };

  const isProvisioningReady = provisioning.status?.state === BillingProvisioningState.READY;

  return (
    <div className={PANEL_CLASS}>
      <TestClockPanelHeader />

      <p className="text-ods-text-primary text-h4">
        {loading ? (
          <LoadingLine type="inherit" as="span" className="w-64 max-w-full" />
        ) : frozenTime ? (
          <>
            Virtual time: <span className="text-ods-warning">{formatDateTime(frozenTime)}</span>
          </>
        ) : (
          <span className="text-ods-text-secondary">Real time (no test clock)</span>
        )}
      </p>

      {/* Provisioning is only trustworthy at READY — after a reset (or a fresh
          registration) the schedulers spend a few minutes rebuilding the Stripe
          customer, and the billing data on this page is stale until they finish.
          The line holds its place from the first frame: its own poll answers after
          the page, and a line arriving then pushed the whole page down. */}
      <p className="text-ods-text-primary text-h4">
        Provisioning:{' '}
        {provisioning.status ? (
          <span className={isProvisioningReady ? 'text-ods-success' : 'text-ods-warning'}>
            {provisioning.status.message}
          </span>
        ) : !loading && provisioning.failed ? (
          <span className="text-ods-text-secondary">unknown</span>
        ) : (
          // Inline, beside its label: a block bar would take a line of its own and drop it when the answer lands.
          <LoadingLine
            type="inherit"
            as="span"
            className="inline-flex w-48 max-w-full align-top"
            regionClassName="contents"
          />
        )}
      </p>

      <form
        className="flex flex-wrap items-end gap-[var(--spacing-system-s)]"
        onSubmit={event => {
          event.preventDefault();
          handleAdvance();
        }}
      >
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <label htmlFor={daysInputId} className="text-ods-text-secondary text-h6">
            Days
          </label>
          <Input
            id={daysInputId}
            type="number"
            min={0}
            step={1}
            value={daysInput}
            disabled={isBusy}
            onChange={event => setDaysInput(event.target.value)}
            className="w-24"
          />
        </div>
        {/* Stripe turns the cycle over at the subscription anchor's time of day, not at
            midnight, so hours are what put the clock just before or just after that
            boundary - the only place period membership and invoice timing can be tested. */}
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <label htmlFor={hoursInputId} className="text-ods-text-secondary text-h6">
            Hours
          </label>
          <Input
            id={hoursInputId}
            type="number"
            min={0}
            step={1}
            value={hoursInput}
            disabled={isBusy}
            onChange={event => setHoursInput(event.target.value)}
            className="w-24"
          />
        </div>
        {/* The first advance also creates the clock and flushes metered usage to
            Stripe, so this can sit in flight for several seconds. */}
        <Button type="submit" variant="accent" loading={advance.isPending} disabled={!isStepValid || isBusy}>
          Advance
        </Button>
        {/* Always available: the backend now handles the no-clock case itself
            (creating one if needed), so it's the tenant's reset switch regardless of
            whether a clock is currently attached. `isBusy` only guards a concurrent
            in-flight mutation. */}
        <Button type="button" variant="outline" disabled={isBusy} onClick={() => setConfirmResetOpen(true)}>
          Reset
        </Button>
      </form>

      <div className="flex flex-col gap-[var(--spacing-system-xs)] border-t border-ods-border pt-[var(--spacing-system-s)]">
        <p className="font-bold text-ods-text-primary text-h5">Seed usage</p>
        <div className="flex flex-wrap items-end gap-[var(--spacing-system-l)]">
          {/* Devices SET the day's peak count — a value below the real device count changes nothing. */}
          <SeedUsageField
            label="Devices"
            disabled={loading}
            metricType="MANAGED_DEVICES"
            successMessage={(value, r) => `Device peak for ${r.billingDate} set to ${r.dayValue}`}
            onSeeded={onClockChanged}
          />
          {/* Tokens are ADDED to the day's sum. */}
          <SeedUsageField
            label="AI tokens"
            disabled={loading}
            metricType="AI_TOKENS"
            successMessage={(value, r) => `Added ${value} tokens — ${r.billingDate} total is ${r.dayValue}`}
            onSeeded={onClockChanged}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="Reset test clock?"
        description="This deletes the test clock together with the tenant's Stripe customer. The subscription rolls back to trial and the virtual date returns to real time. This cannot be undone."
        confirmLabel="Reset"
        variant="destructive"
        isPending={reset.isPending}
        onConfirm={handleReset}
      />
    </div>
  );
}

/**
 * One advance field: blank means "not given" (`undefined`), a non-negative integer is
 * the value, and anything else (negative, fractional, junk) is `null` = invalid.
 */
function parseStep(input: string): number | undefined | null {
  if (input.trim() === '') return undefined;
  const parsed = Number(input);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

interface SeedUsageFieldProps {
  label: string;
  metricType: BillingMetricType;
  successMessage: (value: number, result: SeedTestUsageResult) => string;
  /** Bumps the host page's Relay `fetchKey` so the usage cards re-request the seeded totals. */
  onSeeded: () => void;
  /** Inert while the panel loads. */
  disabled?: boolean;
}

/** Numeric input + Apply for one seedTestUsage metric (dev/stage only, like the rest of the panel). */
function SeedUsageField({ label, metricType, successMessage, onSeeded, disabled = false }: SeedUsageFieldProps) {
  const inputId = useId();
  const { toast } = useToast();
  const seed = useSeedTestUsage();
  const [valueInput, setValueInput] = useState('');

  const parsedValue = Number.parseInt(valueInput, 10);
  const isValueValid = Number.isInteger(parsedValue) && parsedValue >= 1;

  const handleApply = () => {
    if (disabled || !isValueValid || seed.isPending) return;
    seed.mutate(metricType, parsedValue, result => {
      toast({ title: `${label} Seeded`, description: successMessage(parsedValue, result), variant: 'success' });
      onSeeded();
    });
  };

  return (
    <form
      className="flex items-end gap-[var(--spacing-system-s)]"
      onSubmit={event => {
        event.preventDefault();
        handleApply();
      }}
    >
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <label htmlFor={inputId} className="text-ods-text-secondary text-h6">
          {label}
        </label>
        <Input
          id={inputId}
          type="number"
          min={1}
          step={1}
          value={valueInput}
          disabled={disabled || seed.isPending}
          onChange={event => setValueInput(event.target.value)}
          className="w-32"
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        loading={seed.isPending}
        disabled={disabled || !isValueValid || seed.isPending}
      >
        Apply
      </Button>
    </form>
  );
}
