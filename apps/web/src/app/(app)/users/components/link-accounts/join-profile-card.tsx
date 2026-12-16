'use client';

import { providerMark } from '@flamingo-stack/openframe-frontend-core/components/features';
import { RadioGroupItem, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { joinProfileCard_profile$key } from '@/__generated__/joinProfileCard_profile.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { isLiveLink } from '../../utils/profile-presentation';
import { DETAIL_CARD_CLASSES, DetailCell, RowDivider } from '../user-detail/detail-card';
import { profileOriginLabel } from './join-presentation';

const joinProfileCardFragment = graphql`
  fragment joinProfileCard_profile on Profile {
    id
    displayName
    jobTitle
    email
    createdBy
    linkedAccounts {
      id
      system
      state
      connection {
        name
      }
    }
    phones {
      number
    }
    customers {
      organizationId
      name
    }
  }
`;

export const STAYS_LABEL = 'Stays';
export const MOVES_LABEL = 'Moves into it';

/**
 * One of the two profiles on the review (F46, D10): what it holds, and the radio that makes it the one that stays.
 *
 * TODO(FE question #14, design): the control for "Stays: pick one". Phase 1 always lets the technician pick (nobody
 * signs in yet, `keepRule` is TECHNICIAN_PICKS), so until a frame exists it is a radio on each card, with
 * `joinPreview.suggestedKeepId` pre-selected.
 */
export function JoinProfileCard({
  profile: profileKey,
  stays,
}: {
  profile: joinProfileCard_profile$key;
  stays: boolean;
}) {
  const profile = useFragment(joinProfileCardFragment, profileKey);
  const facts = [profile.jobTitle, profile.email].filter(Boolean).join(' · ');
  const liveAccounts = profile.linkedAccounts.filter(account => isLiveLink(account.state));
  return (
    <label
      className={`flex cursor-pointer flex-col gap-[var(--spacing-system-s)] rounded-md border p-[var(--spacing-system-m)] ${
        stays ? 'border-ods-accent' : 'border-ods-border'
      }`}
    >
      <span className="flex items-center gap-[var(--spacing-system-xs)]">
        <RadioGroupItem value={profile.id} aria-label={`${profile.displayName} stays`} />
        <Tag label={stays ? STAYS_LABEL : MOVES_LABEL} variant={stays ? 'primary' : 'grey'} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-ods-text-primary text-h4">{profile.displayName}</span>
        {facts && <span className="truncate text-ods-text-secondary text-h6">{facts}</span>}
        <span className="text-ods-text-secondary text-h6">{profileOriginLabel(profile.createdBy)}</span>
      </span>
      <div className={DETAIL_CARD_CLASSES}>
        <DetailCell className="col-span-full">
          <InfoCell
            label="Directory accounts"
            value={
              liveAccounts.length === 0
                ? 'None linked'
                : liveAccounts
                    .map(account => {
                      const { label } = providerMark(account.system);
                      return account.connection?.name ? `${label} · ${account.connection.name}` : label;
                    })
                    .join(', ')
            }
          />
        </DetailCell>
        <RowDivider at="all" />
        <DetailCell className="col-span-full">
          <InfoCell
            label="Phones"
            value={profile.phones.length === 0 ? 'None' : profile.phones.map(phone => phone.number).join(', ')}
          />
        </DetailCell>
        <RowDivider at="all" />
        <DetailCell className="col-span-full">
          <InfoCell label="Customers" value={profile.customers.map(customer => customer.name).join(', ') || null} />
        </DetailCell>
      </div>
    </label>
  );
}
