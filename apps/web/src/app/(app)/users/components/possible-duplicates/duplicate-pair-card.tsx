'use client';

import {
  Button,
  FloatingTooltip,
  SquareAvatar,
  StripCard,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import type { DuplicatePair, DuplicateProfile } from './possible-duplicate-pair';
import { NOT_THE_SAME_PERSON_HINT, NOT_THE_SAME_PERSON_LABEL } from './use-dismiss-duplicate';

export const LIKELY_SAME_PERSON_TITLE = 'Likely the same person';

interface DuplicatePairCardProps {
  pair: DuplicatePair;
  dismissing: boolean;
  onDismiss: () => void;
}

/**
 * One pair: the keys that agree, the profile from the directory over the one made by hand, and Not the Same Person.
 *
 * TODO(17tkuw6e7w1): Join opens the join preview (`joinPreview`, `joinProfiles`), in the Link accounts ticket. Until
 * then a pair has only Not the Same Person.
 */
export function DuplicatePairCard({ pair, dismissing, onDismiss }: DuplicatePairCardProps) {
  return (
    <StripCard title={LIKELY_SAME_PERSON_TITLE} caption={pair.reasons} titleAs="h4" density="roomy">
      <div className="flex flex-col gap-[var(--spacing-system-s)]">
        <DuplicateProfileLine profile={pair.synced} />
        <DuplicateProfileLine profile={pair.handMade} />
        <div className="flex flex-wrap justify-end gap-[var(--spacing-system-xs)]">
          <FloatingTooltip content={NOT_THE_SAME_PERSON_HINT} side="top" triggerClassName="flex">
            <Button variant="outline" loading={dismissing} disabled={dismissing} onClick={onDismiss}>
              {NOT_THE_SAME_PERSON_LABEL}
            </Button>
          </FloatingTooltip>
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
