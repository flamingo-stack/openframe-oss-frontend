'use client';

import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  tokenBalances_subscription$data,
  tokenBalances_subscription$key,
} from '@/__generated__/tokenBalances_subscription.graphql';
import { EmptyValue } from '@/app/components/shared/empty-value';
import { formatDate, formatUtcDay } from '@/lib/format-date';
import { formatCompactCount } from '@/lib/format-number';
import { BillingRow, SectionBlock } from '../shared/billing-section';

const tokenBalancesFragment = graphql`
  fragment tokenBalances_subscription on SubscriptionDetail {
    usage {
      # Both lists oldest first; expired balances are not listed. validUntil is the
      # last day a balance can be spent (the date the invoice prints for a pack).
      # expiresAt is the instant after it, so it is not read here.
      bonusTokenGrants {
        grantedAt
        tokensGranted
        tokensRemaining
        burnsAtPeriodEnd
        validUntil
      }
      purchasedTokenPacks {
        purchasedAt
        tokensPurchased
        tokensRemaining
        validUntil
      }
    }
  }
`;

type Usage = NonNullable<tokenBalances_subscription$data['usage']>;
type Gift = Usage['bonusTokenGrants'][number];

/** By when a gift has to be spent: a date, the end of the period it was given in, or never. */
function giftDeadline(gift: Gift): string {
  if (gift.validUntil) return `Spend by ${formatDate(gift.validUntil)}`;
  return gift.burnsAtPeriodEnd ? 'Spend by end of billing period' : 'Never expires';
}

/** Under a row: what kind of balance it is, and the day it was credited. */
function BalanceOrigin({ kind, at }: { kind: 'Gift' | 'Purchased'; at: string }) {
  return (
    <p className="flex items-center gap-[var(--spacing-system-xsf)] text-ods-text-secondary text-h6">
      <Tag as="span" size="stamp" variant={kind === 'Gift' ? 'success' : 'grey'} label={kind} className="shrink-0" />
      {formatUtcDay(at)}
    </p>
  );
}

/**
 * Every token balance that can still be spent, beside the free grant: the gifts first, then the purchased packs
 * (Payment Terms 5.4), each with what is left of it and by when it has to be spent. Gifts come first because they are
 * spent first, before anything bought.
 *
 * The figures are per balance, before any debt is settled, so they can add up to more than the cards above: nothing
 * here totals them.
 */
export function TokenBalances({ subscription }: { subscription: tokenBalances_subscription$key }) {
  const data = useFragment(tokenBalancesFragment, subscription);
  const gifts = data.usage?.bonusTokenGrants ?? [];
  const packs = data.usage?.purchasedTokenPacks ?? [];

  if (gifts.length === 0 && packs.length === 0) return null;

  return (
    <SectionBlock title="Token Balance">
      <ul className="flex flex-col gap-[var(--spacing-system-sf)]">
        {gifts.map(gift => (
          <li key={`gift-${gift.grantedAt}`}>
            <BillingRow
              label={`${formatCompactCount(gift.tokensRemaining)} / ${formatCompactCount(gift.tokensGranted)}`}
              value={giftDeadline(gift)}
            />
            <BalanceOrigin kind="Gift" at={gift.grantedAt} />
          </li>
        ))}
        {packs.map(pack => (
          <li key={`pack-${pack.purchasedAt}`}>
            <BillingRow
              label={`${formatCompactCount(pack.tokensRemaining)} / ${formatCompactCount(pack.tokensPurchased)}`}
              value={pack.validUntil ? `Valid until ${formatDate(pack.validUntil)}` : <EmptyValue />}
            />
            <BalanceOrigin kind="Purchased" at={pack.purchasedAt} />
          </li>
        ))}
      </ul>
    </SectionBlock>
  );
}
