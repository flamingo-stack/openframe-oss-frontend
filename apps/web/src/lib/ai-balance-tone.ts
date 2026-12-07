/**
 * How the AI token balance is doing, in the three states every surface that
 * shows it agrees on: the Paid AI Tokens card, the block under it, and the
 * app-wide balance bar.
 *
 * One module because the three are read together — a red card over a yellow bar
 * would be two answers to one question — and because the bar lives in the app
 * shell, which must not import the billing page to find out.
 *
 * AI runs on the free tokens first (the period's grant and any gift) and on the
 * purchased balance after that, so the balance is only in play once they are
 * spent: a bank of zero beside an untouched grant or gift is nothing to warn about.
 */
export type AiBalanceTone = 'default' | 'warning' | 'error';

/**
 * Where "running low" starts, in tokens. The mockups draw the warning at 1M — a
 * few conversations on a premium model — and there is no cap to state it as a
 * share of, so it is a fixed figure rather than a ratio.
 */
export const AI_BALANCE_LOW_TOKENS = 1_000_000;

export interface AiBalanceInput {
  /** The free tokens, gifts included, and how much of them is spent (`freeTokensOf`). */
  freeTokens: number;
  freeUsed: number;
  /** Prepaid tokens still available (`usage.purchasedTokensRemaining`). */
  purchasedRemaining: number;
  /** Where "running low" starts, in tokens (`useAiBalanceLowTokens`). Unset, the fixed 1M; null while it is not known
   *  yet, which holds the warning back (a late yellow, never one that disappears a moment later). */
  lowTokens?: number | null;
}

/** The Auto Top-Up arrangement as `autoTopUpSettings` answers it, or null when it could not be read. */
export interface AutoTopUpThreshold {
  readonly enabled: boolean;
  readonly thresholdTokens?: number | null;
}

/**
 * Where "running low" starts for this workspace: the level Auto Top-Up refills at, when it is on, so the yellow
 * comes exactly when a refill would; the fixed 1M otherwise (off, unset, or not readable).
 */
export function aiBalanceLowTokens(settings: AutoTopUpThreshold | null | undefined): number {
  const threshold = settings?.enabled ? Number(settings.thresholdTokens ?? 0) : 0;
  return threshold > 0 ? threshold : AI_BALANCE_LOW_TOKENS;
}

/** One gift as `usage.bonusTokenGrants` lists it: tokens granted by hand, and what is left of them. */
export interface GiftedTokenGrant {
  readonly tokensGranted: number;
  readonly tokensRemaining: number;
}

/** The usage figures the free side is read from. Every operation that colours the balance selects all three. */
export interface FreeTokenUsage {
  readonly aiTokensFree: number;
  readonly aiTokensFreeUsed: number;
  readonly bonusTokenGrants: ReadonlyArray<GiftedTokenGrant>;
}

/** The free side of AI: the plan's grant for the period plus every gift still listed, and how much of it is spent. */
export interface FreeTokens {
  /** The plan's grant for the period alone (`aiTokensFree`): what Current Plan states as "/ month". */
  monthly: number;
  /** Granted by hand, still spendable. */
  gifted: number;
  /** `monthly + gifted`, and how much of that is gone. */
  total: number;
  used: number;
}

/**
 * Gifts are free tokens to the customer and are spent before anything bought, so they count on the free side: a
 * workspace with a gift left is not told its balance is empty. The backend reports them apart from `aiTokensFree`,
 * which stays the plan's grant, so the sum is made here, once, for every surface that shows it.
 */
export function freeTokensOf(usage: FreeTokenUsage): FreeTokens {
  // GraphQL `Long` arrives as a string or a number depending on its size.
  const monthly = Number(usage.aiTokensFree);
  let gifted = 0;
  let giftedSpent = 0;
  for (const grant of usage.bonusTokenGrants) {
    const granted = Number(grant.tokensGranted);
    gifted += granted;
    giftedSpent += Math.max(0, granted - Number(grant.tokensRemaining));
  }
  return { monthly, gifted, total: monthly + gifted, used: Number(usage.aiTokensFreeUsed) + giftedSpent };
}

/** The grant is spent: from here on, AI draws from the balance or stops. */
export function aiFreeTokensExhausted({
  freeTokens,
  freeUsed,
}: Pick<AiBalanceInput, 'freeTokens' | 'freeUsed'>): boolean {
  return freeUsed >= freeTokens;
}

export function aiBalanceTone(input: AiBalanceInput): AiBalanceTone {
  if (!aiFreeTokensExhausted(input)) return 'default';
  if (input.purchasedRemaining <= 0) return 'error';
  if (input.lowTokens === null) return 'default';
  return input.purchasedRemaining <= (input.lowTokens ?? AI_BALANCE_LOW_TOKENS) ? 'warning' : 'default';
}
