'use client';

import {
  type ActionRequirement,
  Button,
  FloatingTooltip,
  SquareAvatar,
  StripCard,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import type { DuplicatePair, DuplicateProfile } from './possible-duplicate-pair';
import { NOT_THE_SAME_PERSON_HINT, NOT_THE_SAME_PERSON_LABEL } from './use-dismiss-duplicate';

export const LIKELY_SAME_PERSON_TITLE = 'Likely the same person';

export const JOIN_LABEL = 'Join';

const JOIN_HINT = 'The same person: review both profiles and join them into one.';

interface DuplicatePairCardProps {
  pair: DuplicatePair;
  dismissing: boolean;
  onDismiss: () => void;
  /**
   * What both actions need (Manage on Cloud tenants, RBAC): unmet, they are drawn disabled with the reason in place of
   * their hint.
   */
  requires?: ActionRequirement;
}

/**
 * One pair: the keys that agree, the profile from the directory over the one made by hand, Not the Same Person, and
 * Join, which opens the Link accounts wizard at the review of this pair (`joinPreview`, then `joinProfiles`).
 */
export function DuplicatePairCard({ pair, dismissing, onDismiss, requires }: DuplicatePairCardProps) {
  const unmet = isUnmet(requires);
  return (
    <StripCard title={LIKELY_SAME_PERSON_TITLE} caption={pair.reasons} titleAs="h4" density="roomy">
      <div className="flex flex-col gap-[var(--spacing-system-s)]">
        <DuplicateProfileLine profile={pair.synced} />
        <DuplicateProfileLine profile={pair.handMade} />
        <div className="flex flex-wrap justify-end gap-[var(--spacing-system-xs)]">
          <RequirementTooltip requires={requires}>
            <FloatingTooltip content={NOT_THE_SAME_PERSON_HINT} side="top" triggerClassName="flex" disabled={unmet}>
              <Button variant="outline" loading={dismissing} disabled={dismissing || unmet} onClick={onDismiss}>
                {NOT_THE_SAME_PERSON_LABEL}
              </Button>
            </FloatingTooltip>
          </RequirementTooltip>
          <RequirementTooltip requires={requires}>
            <FloatingTooltip content={JOIN_HINT} side="top" triggerClassName="flex" disabled={unmet}>
              <Button variant="accent" href={pair.joinHref} disabled={dismissing || unmet}>
                {JOIN_LABEL}
              </Button>
            </FloatingTooltip>
          </RequirementTooltip>
        </div>
      </div>
    </StripCard>
  );
}

/** One profile of the pair: its name linking to its page, title · email, and where it comes from. */
function DuplicateProfileLine({ profile }: { profile: DuplicateProfile }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-s)]">
      <SquareAvatar alt={profile.name} fallback={profile.name} size="sm" variant="round" />
      <div className="flex min-w-0 flex-col">
        <Link href={profile.href} className="truncate text-ods-text-primary text-h5 hover:text-ods-accent">
          {profile.name}
        </Link>
        {profile.line && <span className="truncate text-ods-text-secondary text-h6">{profile.line}</span>}
        <span className="truncate text-ods-text-secondary text-h6">{profile.origin}</span>
      </div>
    </div>
  );
}
