import type { ChatUsagePanelData, DialogTokenUsage } from '@flamingo-stack/openframe-frontend-core/components/chat';
import type { mingoUsageHydratorQuery as MingoUsageHydratorQueryType } from '@/__generated__/mingoUsageHydratorQuery.graphql';
import { SubscriptionStatus } from '@/generated/schema-enums';
import { aiBalanceTone, type FreeTokenUsage, freeTokensOf } from '@/lib/ai-balance-tone';

export type CompanyUsage = Pick<ChatUsagePanelData, 'free' | 'balance' | 'companyLoading'>;

type HydratedSubscription = NonNullable<MingoUsageHydratorQueryType['response']['subscription']>;
type HydratedUsage = NonNullable<HydratedSubscription['usage']>;

/** The hydrator's subscription with its gifts resolved (`withBonusTokenGrants`). */
export type CompanySubscription =
  | (Omit<HydratedSubscription, 'usage'> & {
      readonly usage: (Omit<HydratedUsage, 'bonusTokenGrants'> & Pick<FreeTokenUsage, 'bonusTokenGrants'>) | null;
    })
  | null
  | undefined;

/**
 * The panel's company rows from the subscription's usage, as the billing page's cards state them: Free AI Tokens is
 * the period's grant plus gifts, the balance is what was bought. A trial has no balance to colour.
 */
export function companyUsageOf(
  subscription: CompanySubscription,
  lowTokens: number | null,
  loading: boolean,
): CompanyUsage {
  const usage = subscription?.usage;
  if (!usage) return { free: null, balance: null, companyLoading: loading };
  const free = freeTokensOf(usage);
  const tokens = Number(usage.purchasedTokensRemaining);
  const tone =
    subscription.status === SubscriptionStatus.TRIAL
      ? 'default'
      : aiBalanceTone({ freeTokens: free.total, freeUsed: free.used, purchasedRemaining: tokens, lowTokens });
  return {
    free: { used: free.used, total: free.total },
    balance: { tokens, usd: usage.purchasedTokensRemainingUsd, tone },
    companyLoading: false,
  };
}

/**
 * The last reply's tokens by kind, when the backend reported the split: the three input parts and the output add up
 * to the counter's figure. Without the split there is no breakdown, never a guessed one (all of it as Input).
 */
export function breakdownOf(usage: DialogTokenUsage | null): ChatUsagePanelData['breakdown'] {
  if (!usage) return null;
  const { uncachedInputTokensSize: input, cacheReadTokensSize: cacheRead, cacheWriteTokensSize: cacheWrite } = usage;
  if (typeof input !== 'number' || typeof cacheRead !== 'number' || typeof cacheWrite !== 'number') return null;
  return { input, cacheRead, cacheWrite, output: usage.outputTokensSize };
}

/** Nothing read yet: the company rows draw skeletons, the breakdown dashes. */
export const UNREAD_COMPANY_USAGE: CompanyUsage = { free: null, balance: null, companyLoading: true };

/**
 * The Usage panel behind Mingo's token counter: the company rows (`MingoUsageHydrator`) and the open dialog's split
 * and compaction ratio. The counter itself supplies the chat's figures, so the panel and the counter never disagree.
 */
export function buildUsagePanel(company: CompanyUsage, dialogTokenUsage: DialogTokenUsage | null): ChatUsagePanelData {
  return {
    ...company,
    context: { used: null, limit: null, compactionThreshold: dialogTokenUsage?.compactionThreshold ?? null },
    breakdown: breakdownOf(dialogTokenUsage),
  };
}
