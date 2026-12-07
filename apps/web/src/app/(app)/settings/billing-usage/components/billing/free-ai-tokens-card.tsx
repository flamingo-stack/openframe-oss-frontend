'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { freeAiTokensCard_subscription$key } from '@/__generated__/freeAiTokensCard_subscription.graphql';
import { useAiBalanceLowTokens } from '@/app/hooks/use-ai-balance-low-tokens';
import { formatCompactCount } from '@/lib/format-number';
import { type AiBalanceState, aiBalanceState } from '../shared/ai-balance-state';
import { StatSuffix, UsageStatCard } from '../shared/usage-stat-card';

const freeAiTokensCardFragment = graphql`
  fragment freeAiTokensCard_subscription on SubscriptionDetail {
    ...aiBalanceState_subscription
  }
`;

/**
 * Under the figure: how the free tokens are made up. With a gift it names both parts, since a gift neither renews
 * monthly nor comes with the trial.
 */
function freeTokensCaption({ isTrial, monthly, gifted }: AiBalanceState): string {
  if (gifted <= 0) return isTrial ? 'Included with trial' : 'Updated monthly';
  return `${formatCompactCount(monthly)} ${isTrial ? 'trial' : 'monthly'} + ${formatCompactCount(gifted)} gifted`;
}

/** The free tokens (the period's grant plus any gift), and how much of them is gone. */
export function FreeAiTokensCard({ subscription }: { subscription: freeAiTokensCard_subscription$key | null }) {
  const data = useFragment(freeAiTokensCardFragment, subscription);
  const lowTokens = useAiBalanceLowTokens();
  // One card, both forms: while the subscription is on its way the card draws its figure and caption as bars.
  const ai = useLoadingScope() || data == null ? null : aiBalanceState(data, lowTokens);

  return (
    <UsageStatCard
      title="Free AI Tokens"
      loading={ai == null}
      tone={ai?.freeTone}
      value={
        ai && (
          <>
            {formatCompactCount(ai.freeUsed)}
            <StatSuffix>/{formatCompactCount(ai.free)}</StatSuffix>
          </>
        )
      }
      caption={ai && freeTokensCaption(ai)}
    />
  );
}
