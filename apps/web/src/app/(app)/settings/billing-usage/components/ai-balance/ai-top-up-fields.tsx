'use client';

import { CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Input, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useId } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatWholeCurrency } from '@/lib/format-currency';
import { formatCompactCount } from '@/lib/format-number';
import { type AiTopUp, CUSTOM_TOP_UP, NO_TOP_UP } from './use-ai-top-up';

/** What the balance is, stated over the fields in the billing page's modal. */
export const AI_BALANCE_EXPLANATION = 'One unified balance powers AI assistants across all supported models.';

/**
 * The catalog answered without a rate for the AI product, so no amount here
 * can be shown in tokens. Said as the error it is: a bar in its place used to
 * promise a figure that was never coming, and read as a page still loading.
 */
const RATE_UNAVAILABLE_MESSAGE =
  "Couldn't load the token rate: the plan catalog has no price for the AI product, so these amounts can't be shown in tokens. Contact support if this persists.";

/** The words a surface may say its own way. */
export interface TopUpWording {
  /** The tile that chooses nothing, where `AiTopUp.allowNone` offers it. */
  noneTitle: string;
  noneSubtitle: string;
  customSubtitle: string;
  /** The label of the field behind Custom. */
  customField: string;
}

const DEFAULT_WORDING: TopUpWording = {
  noneTitle: "Don't top up",
  noneSubtitle: 'Manage your balance later',
  customSubtitle: 'Enter Your Amount',
  customField: 'Top Up Amount',
};

interface AiTopUpFieldsProps {
  topUp: AiTopUp;
  /** The uppercase label over the amounts; none where the surface heads them itself. */
  label?: string;
  wording?: TopUpWording;
  /** The tiles' columns, two where they fit unless given. */
  tilesClassName?: string;
  /** The custom field was left: the paywall checks the amount then, the modal only on its button. */
  onCustomBlur?: () => void;
  /** Blocks every control — a purchase in flight, or a catalog that has not landed. */
  disabled?: boolean;
  /**
   * The catalog has not landed: a bar holds the line where each token figure
   * goes. Once it has, a missing rate is an error, not a wait — see
   * `RATE_UNAVAILABLE_MESSAGE`.
   */
  loading?: boolean;
}

/**
 * The top-up amount, as controls: "Don't top up" where the surface allows it,
 * the presets, a custom choice, and the field behind it.
 *
 * Shared because the billing page's Manage AI Balance modal and the paywall's
 * AI credit ask the exact same question of the same catalog rate.
 * They differ only in what they do with the answer — everything the user sees
 * and does is here, once.
 */
export function AiTopUpFields({
  topUp,
  label,
  wording = DEFAULT_WORDING,
  tilesClassName = 'content-sm:grid-cols-2',
  onCustomBlur,
  disabled = false,
  loading: loadingProp = false,
}: AiTopUpFieldsProps) {
  const loading = useLoadingScope() || loadingProp;
  const customInputId = useId();
  const rateUnavailable = !loading && !topUp.hasRate;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
        {label && <p className="text-ods-text-secondary text-h5">{label}</p>}
        <div className={cn('grid grid-cols-1 gap-[var(--spacing-system-xsf)]', tilesClassName)}>
          {topUp.allowNone && (
            <TopUpTile
              selected={topUp.selection === NO_TOP_UP}
              disabled={disabled}
              title={wording.noneTitle}
              subtitle={wording.noneSubtitle}
              onSelect={topUp.selectNone}
            />
          )}
          {topUp.presets.map(usd => {
            const tokens = topUp.tokensForUsd(usd);
            return (
              <TopUpTile
                key={usd}
                selected={topUp.selection === usd}
                disabled={disabled}
                title={formatWholeCurrency(usd)}
                // The count is a catalog figure: `null` while it loads, which the
                // tile draws as a bar of its line. Landed without a rate, the line
                // says there is no figure.
                subtitle={loading ? null : tokens == null ? EMPTY_VALUE : `${formatCompactCount(tokens)} tokens`}
                onSelect={() => topUp.selectPreset(usd)}
              />
            );
          })}
          <TopUpTile
            selected={topUp.selection === CUSTOM_TOP_UP}
            disabled={disabled}
            title="Custom"
            subtitle={wording.customSubtitle}
            onSelect={topUp.selectCustom}
          />
        </div>
        {rateUnavailable && <p className="text-ods-error text-h6">{RATE_UNAVAILABLE_MESSAGE}</p>}
        {/* Nothing picked yet, said once a submit has asked for it. A custom
            figure's problems go under its own field instead. */}
        {topUp.error != null && topUp.selection !== CUSTOM_TOP_UP && (
          <p className="text-ods-error text-h6">{topUp.error}</p>
        )}
      </div>

      {topUp.selection === CUSTOM_TOP_UP && (
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <Input
            id={customInputId}
            label={wording.customField}
            labelVariant="large"
            type="text"
            inputMode="numeric"
            placeholder="0"
            value={topUp.customUsd}
            disabled={disabled}
            error={topUp.error ?? undefined}
            endAdornment={<span className="text-ods-text-secondary text-h6">USD</span>}
            onChange={event => topUp.setCustomUsd(event.target.value)}
            onBlur={onCustomBlur}
          />
          {/* Holds its line whether or not there is an amount yet, so typing
              one does not push the rest of the form down. */}
          <p className="min-h-5 text-ods-text-secondary text-h6">
            {topUp.tokens != null ? `${formatCompactCount(topUp.tokens)} tokens` : ''}
          </p>
        </div>
      )}
    </div>
  );
}

interface TopUpTileProps {
  selected: boolean;
  disabled: boolean;
  title: ReactNode;
  /** `null` while it is read: the tile draws a bar of its line. */
  subtitle: ReactNode | null;
  onSelect: () => void;
}

/**
 * One amount, as a button rather than a radio: the grid is four independent
 * choices of the same shape, and the check mark on the chosen one is the whole
 * selected state — there is no list semantics here for a radio group to carry. It draws its own subtitle bar while
 * the subtitle is read (`null`).
 */
function TopUpTile({ selected, disabled, title, subtitle, onSelect }: TopUpTileProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex h-16 items-center gap-[var(--spacing-system-xsf)] rounded-md border px-[var(--spacing-system-mf)] py-[var(--spacing-system-sf)] text-left transition-colors',
        selected ? 'border-ods-accent bg-ods-warning-secondary' : 'border-ods-border bg-ods-card hover:bg-ods-bg-hover',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="truncate text-ods-text-primary text-h4">{title}</span>
        <span className={cn('truncate text-h6', selected ? 'text-ods-accent' : 'text-ods-text-secondary')}>
          {subtitle == null ? (
            <LoadingLine type="inherit" as="span" className="w-16" regionClassName="contents" />
          ) : (
            subtitle
          )}
        </span>
      </span>
      {selected && <CheckCircleIcon className="size-6 shrink-0 text-ods-accent" />}
    </button>
  );
}
