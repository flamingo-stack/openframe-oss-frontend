import { graphql, readInlineData } from 'react-relay';
import type {
  bonusTokenGrantFields_grant$data,
  bonusTokenGrantFields_grant$key,
} from '@/__generated__/bonusTokenGrantFields_grant.graphql';

/**
 * One gifted token grant, as every query that lists `bonusTokenGrants` selects it.
 *
 * A grant has no id, so Relay keeps the list under the subscription's usage record and each answer replaces it whole.
 * A query that selected fewer fields (the Mingo usage panel refetches every minute) would hand the billing page a
 * grant credited since its own answer with no date and no deadline. So no query selects a subset: they all spread this.
 */
export const bonusTokenGrantFieldsFragment = graphql`
  fragment bonusTokenGrantFields_grant on BonusTokenGrant @inline {
    grantedAt
    tokensGranted
    tokensRemaining
    burnsAtPeriodEnd
    validUntil
  }
`;

export type BonusTokenGrant = Omit<bonusTokenGrantFields_grant$data, ' $fragmentType'>;

export function readBonusTokenGrants(refs: ReadonlyArray<bonusTokenGrantFields_grant$key>): BonusTokenGrant[] {
  return refs.map(ref => {
    const { grantedAt, tokensGranted, tokensRemaining, burnsAtPeriodEnd, validUntil } = readInlineData(
      bonusTokenGrantFieldsFragment,
      ref,
    );
    return { grantedAt, tokensGranted, tokensRemaining, burnsAtPeriodEnd, validUntil };
  });
}

/** A usage read with its grants resolved, for the readers that work on plain figures (`freeTokensOf`). */
export function withBonusTokenGrants<
  T extends { readonly bonusTokenGrants: ReadonlyArray<bonusTokenGrantFields_grant$key> },
>(usage: T): Omit<T, 'bonusTokenGrants'> & { readonly bonusTokenGrants: BonusTokenGrant[] } {
  return { ...usage, bonusTokenGrants: readBonusTokenGrants(usage.bonusTokenGrants) };
}
