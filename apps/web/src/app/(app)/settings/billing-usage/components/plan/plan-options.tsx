'use client';

import {
  Label,
  RadioGroup,
  RadioGroupItem,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useId } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { formatShortCurrency } from '@/lib/format-currency';
import { formatCount } from '@/lib/format-number';
import type { DevicePlanMode } from './plan-selection';
import { QuantityStepper } from './quantity-stepper';
import type { DevicePlanSelection } from './use-device-plan-selection';

interface PlanOptionsProps {
  plan: DevicePlanSelection;
  /** Every managed device; decides whether the minimum is said as a price or as a device count. */
  fleetSize: number | null;
  loading: boolean;
}

/**
 * The paywall's two ways to pay for devices, as radio cards with their rate and minimum, and the device count of a
 * prepaid year under them. The Change Plan modal asks the same with `DevicePlanPicker`, over the same selection.
 */
export function PlanOptions({ plan, fleetSize, loading: loadingProp }: PlanOptionsProps) {
  const loading = useLoadingScope() || loadingProp;
  const { catalog, mode, quantity, unitSize, quantityTooSmall, quantityNotDivisible } = plan;
  const { paygUnitPrice, annualUnitPrice, minDevices, minAnnualDevices, discountPercent } = catalog;

  // A fleet over the minimum pays for its own count, so the minimum is only named; under it, it is what they pay.
  const minimumNote = (devices: number, price: string) =>
    (fleetSize ?? 0) > devices
      ? `${formatCount(devices)}-device minimum`
      : `${price} minimum, covers up to ${formatCount(devices)} devices`;

  const quantityError = quantityTooSmall
    ? `Minimum ${formatCount(minAnnualDevices)} devices`
    : quantityNotDivisible
      ? `Must be a multiple of ${formatCount(unitSize)} devices`
      : undefined;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <RadioGroup
        aria-label="Plan"
        value={mode}
        onValueChange={value => plan.setMode(value as DevicePlanMode)}
        disabled={loading}
        className="grid-cols-1 gap-[var(--spacing-system-m)] content-lg:grid-cols-2"
      >
        {(loading || paygUnitPrice != null) && (
          <PlanOption
            value="PAYG"
            selected={mode === 'PAYG'}
            title="Monthly, pay as you go"
            rate={paygUnitPrice}
            note={
              paygUnitPrice != null &&
              minimumNote(minDevices, `${formatShortCurrency(minDevices * paygUnitPrice)} a month`)
            }
          />
        )}
        {(loading || annualUnitPrice != null) && (
          <PlanOption
            value="ANNUAL"
            selected={mode === 'ANNUAL'}
            title={discountPercent > 0 ? `Annual, save ${discountPercent}%` : 'Annual'}
            rate={annualUnitPrice}
            note={
              annualUnitPrice != null &&
              minimumNote(minAnnualDevices, `${formatShortCurrency(minAnnualDevices * annualUnitPrice * 12)} a year`)
            }
          />
        )}
      </RadioGroup>

      {mode === 'ANNUAL' && (
        <div className="flex flex-wrap items-center gap-[var(--spacing-system-xsf)] rounded-md border border-ods-border bg-ods-card px-[var(--spacing-system-mf)] py-[var(--spacing-system-sf)]">
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-ods-text-primary text-h4">Devices to include</p>
            <p className="text-ods-text-secondary text-h6">Prepaid for 12 months</p>
          </div>
          <QuantityStepper
            value={quantity}
            min={minAnnualDevices}
            step={unitSize}
            label="Number of devices"
            error={quantityError}
            onChange={plan.setQuantity}
            // Whatever was typed is clamped into range when editing ends, so the form cannot be left on a plan nobody
            // can buy.
            onCommit={plan.commitQuantity}
          />
        </div>
      )}
    </div>
  );
}

interface PlanOptionProps {
  value: DevicePlanMode;
  selected: boolean;
  title: string;
  /** $ per device per month; `null` while it is read, drawn as a bar with the note. */
  rate: number | null;
  note: ReactNode;
}

/** One plan as a card: the whole surface is the radio's label. */
function PlanOption({ value, selected, title, rate, note }: PlanOptionProps) {
  const id = useId();
  return (
    <Label
      variant="surface"
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-[var(--spacing-system-sf)] rounded-md border p-[var(--spacing-system-mf)] transition-colors',
        selected ? 'border-ods-accent bg-ods-warning-secondary' : 'border-ods-border bg-ods-card hover:bg-ods-bg-hover',
      )}
    >
      <RadioGroupItem id={id} value={value} />
      <span className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <span className="text-ods-text-primary text-h4">{title}</span>
        {rate == null ? (
          <>
            <LoadingLine as="span" type="h3" className="w-40" />
            <LoadingLine as="span" type="h6" className="w-48" />
          </>
        ) : (
          <>
            <span className={cn('text-h6', selected ? 'text-ods-text-primary' : 'text-ods-text-secondary')}>
              <span className="text-ods-text-primary text-h3">{formatShortCurrency(rate)}</span> per device a month
            </span>
            {/* Secondary text is too faint on the selected card's fill. */}
            <span className={cn('text-h6', selected ? 'text-ods-text-primary' : 'text-ods-text-secondary')}>
              {note}
            </span>
          </>
        )}
      </span>
    </Label>
  );
}
