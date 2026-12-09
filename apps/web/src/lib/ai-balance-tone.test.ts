import { describe, expect, it } from 'vitest';

import {
  AI_BALANCE_LOW_TOKENS,
  aiBalanceLowTokens,
  aiBalanceTone,
  aiFreeTokensExhausted,
  freeTokensOf,
} from './ai-balance-tone';

const grant = { freeTokens: 10_000_000, freeUsed: 10_000_000 };

describe('freeTokensOf', () => {
  it('is the period grant alone without gifts', () => {
    expect(freeTokensOf({ aiTokensFree: 10_000_000, aiTokensFreeUsed: 4_000_000, bonusTokenGrants: [] })).toEqual({
      monthly: 10_000_000,
      gifted: 0,
      total: 10_000_000,
      used: 4_000_000,
    });
  });

  it('adds every gift to the total and what is spent of it to the used count', () => {
    const free = freeTokensOf({
      aiTokensFree: 10_000_000,
      aiTokensFreeUsed: 8_136_475,
      bonusTokenGrants: [
        { tokensGranted: 5_000_000, tokensRemaining: 4_727_133 },
        { tokensGranted: 1_000_000, tokensRemaining: 1_000_000 },
      ],
    });
    expect(free).toEqual({ monthly: 10_000_000, gifted: 6_000_000, total: 16_000_000, used: 8_409_342 });
  });

  it('leaves the balance unwarned while a gift is left, and warns once it is spent too', () => {
    const giftLeft = freeTokensOf({
      aiTokensFree: 10_000_000,
      aiTokensFreeUsed: 10_000_000,
      bonusTokenGrants: [{ tokensGranted: 5_000_000, tokensRemaining: 1 }],
    });
    expect(aiBalanceTone({ freeTokens: giftLeft.total, freeUsed: giftLeft.used, purchasedRemaining: 0 })).toBe(
      'default',
    );

    const giftSpent = freeTokensOf({
      aiTokensFree: 10_000_000,
      aiTokensFreeUsed: 10_000_000,
      bonusTokenGrants: [{ tokensGranted: 5_000_000, tokensRemaining: 0 }],
    });
    expect(aiBalanceTone({ freeTokens: giftSpent.total, freeUsed: giftSpent.used, purchasedRemaining: 0 })).toBe(
      'error',
    );
  });
});

describe('aiFreeTokensExhausted', () => {
  it('is spent once the used count reaches the grant', () => {
    expect(aiFreeTokensExhausted({ freeTokens: 10, freeUsed: 9 })).toBe(false);
    expect(aiFreeTokensExhausted({ freeTokens: 10, freeUsed: 10 })).toBe(true);
    expect(aiFreeTokensExhausted({ freeTokens: 10, freeUsed: 11 })).toBe(true);
  });
});

describe('aiBalanceTone', () => {
  it('says nothing while the grant lasts, whatever the bank holds', () => {
    expect(aiBalanceTone({ freeTokens: 10, freeUsed: 3, purchasedRemaining: 0 })).toBe('default');
  });

  it('warns at the low mark and errors on an empty bank once the grant is spent', () => {
    expect(aiBalanceTone({ ...grant, purchasedRemaining: AI_BALANCE_LOW_TOKENS + 1 })).toBe('default');
    expect(aiBalanceTone({ ...grant, purchasedRemaining: AI_BALANCE_LOW_TOKENS })).toBe('warning');
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 0 })).toBe('error');
  });
});

describe('aiBalanceLowTokens', () => {
  it('is the Auto Top-Up level while Auto Top-Up is on', () => {
    expect(aiBalanceLowTokens({ enabled: true, thresholdTokens: 2_500_000 })).toBe(2_500_000);
  });

  it('is the fixed 1M when Auto Top-Up is off, has no level, or could not be read', () => {
    expect(aiBalanceLowTokens({ enabled: false, thresholdTokens: 2_500_000 })).toBe(AI_BALANCE_LOW_TOKENS);
    expect(aiBalanceLowTokens({ enabled: true, thresholdTokens: null })).toBe(AI_BALANCE_LOW_TOKENS);
    expect(aiBalanceLowTokens(null)).toBe(AI_BALANCE_LOW_TOKENS);
  });

  it('turns the balance yellow at the Auto Top-Up level', () => {
    const lowTokens = aiBalanceLowTokens({ enabled: true, thresholdTokens: 2_500_000 });
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 2_500_001, lowTokens })).toBe('default');
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 2_500_000, lowTokens })).toBe('warning');
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 0, lowTokens })).toBe('error');
  });

  it('holds the yellow back while the level is not known, but still says an empty balance', () => {
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 1, lowTokens: null })).toBe('default');
    expect(aiBalanceTone({ ...grant, purchasedRemaining: 0, lowTokens: null })).toBe('error');
  });
});
