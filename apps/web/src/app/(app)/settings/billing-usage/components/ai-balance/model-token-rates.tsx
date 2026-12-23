'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ModelTokenRates,
  ModelTokenRatesPopover as RatesPopover,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { modelTokenRatesQuery as ModelTokenRatesQueryType } from '@/__generated__/modelTokenRatesQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';

const modelTokenRatesQuery = graphql`
  query modelTokenRatesQuery {
    aiModelRates {
      modelName
      displayName
      providerType
      inputTokenRate
      outputTokenRate
    }
  }
`;

interface ModelTokenRatesPopoverProps {
  /**
   * Whether the balance these rates draw on refills itself — the panel's first
   * line on the billing page, where the balance is a standing figure. Left out
   * on the paywall, where there is no balance yet to have that state, and while
   * the arrangement has not been read.
   */
  autoTopUpEnabled?: boolean;
  className?: string;
}

/**
 * The question-mark button that opens the rates, for every card that counts in
 * tokens: the paywall's AI Token Balance card and the billing page's Paid AI
 * Tokens counter. The table, its trigger and every state of it are the shared
 * library's (`ModelTokenRates`, the one the website's pricing page shows too);
 * this file only READS the rates, and keeps that read inside the panel.
 *
 * Two self-contained boundaries, because this is a TOOLTIP: nothing it does may
 * reach the page it is opened from.
 *
 * Suspense — the rates query is fetched lazily on open, so it must not suspend
 * the page-level boundary (that would flash the full-page skeleton).
 *
 * ContentErrorBoundary — `aiModelRates` is `[AiModelRate!]!`, and a locked workspace has
 * it refused with `SUBSCRIPTION_TRIAL_EXPIRED`. Non-null means the refusal nulls
 * the whole payload, which Relay throws on; unbounded that throw reached the root
 * and took down the paywall — the one screen a locked workspace must be able to
 * use.
 */
export function ModelTokenRatesPopover({ autoTopUpEnabled, className }: ModelTokenRatesPopoverProps) {
  return (
    <RatesPopover triggerClassName={className}>
      <ContentErrorBoundary
        label="ModelTokenRates"
        fallback={() => <ModelTokenRates status="error" autoTopUpEnabled={autoTopUpEnabled} />}
      >
        <LoadedModelTokenRates autoTopUpEnabled={autoTopUpEnabled} />
      </ContentErrorBoundary>
    </RatesPopover>
  );
}

/** The rates table over its read, with its own boundary: in its scope the reader draws its own loading form. */
function LoadedModelTokenRates({ autoTopUpEnabled }: Pick<ModelTokenRatesPopoverProps, 'autoTopUpEnabled'>) {
  return (
    <LoadingSuspense label="Loading model rates">
      <ModelTokenRatesReader autoTopUpEnabled={autoTopUpEnabled} />
    </LoadingSuspense>
  );
}

function ModelTokenRatesReader({ autoTopUpEnabled }: Pick<ModelTokenRatesPopoverProps, 'autoTopUpEnabled'>) {
  // In a loading scope (its boundary's fallback) it draws the table with no rates and runs no read.
  if (useLoadingScope()) return <ModelTokenRates autoTopUpEnabled={autoTopUpEnabled} />;
  return <ModelTokenRatesLive autoTopUpEnabled={autoTopUpEnabled} />;
}

function ModelTokenRatesLive({ autoTopUpEnabled }: Pick<ModelTokenRatesPopoverProps, 'autoTopUpEnabled'>) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<ModelTokenRatesQueryType>(
    modelTokenRatesQuery,
    {},
    {
      // Opened from the paywall, which the lock screen shows — so it has to
      // load on a locked workspace too (see `subscription-gate.ts`).
      fetchPolicy: 'store-and-network',
      fetchKey: retryKey,
      networkCacheConfig: { metadata: { skipSubscriptionGate: true } },
    },
  );
  // Field by field: the table takes its own shape, and each field the query asks for is read here.
  const rates = data.aiModelRates.map(rate => ({
    modelName: rate.modelName,
    displayName: rate.displayName,
    providerType: rate.providerType,
    inputTokenRate: rate.inputTokenRate,
    outputTokenRate: rate.outputTokenRate,
  }));
  return <ModelTokenRates rates={rates} autoTopUpEnabled={autoTopUpEnabled} />;
}
