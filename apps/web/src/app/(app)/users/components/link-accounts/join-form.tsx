'use client';

import { ModalV2Content } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { JoinProfilesInput } from '@/__generated__/useJoinProfilesMutation.graphql';
import { ProfileField } from '@/generated/schema-enums';
import { Choice, NOTE_CLASSES } from './join-choice';
import { JoinFooter } from './join-footer';
import { joinSide, joinValueRule, keptProfileId, shownProfileId } from './join-presentation';
import {
  fixedValuesText,
  JOIN_UNDO_TEXT,
  type JoinProfile,
  joinBlockText,
  joinIntoOption,
  joinIntro,
  picksKeptProfile,
} from './join-texts';

/** What `joinPreview` answers for a pair. */
export interface JoinPair {
  first: JoinProfile;
  second: JoinProfile;
  suggestedKeepId: string | null | undefined;
  /** Set: the pair cannot be joined, for this reason (`JoinBlock`). */
  blockedBy: string | null | undefined;
}

export interface JoinPicks {
  /** The profile the technician made the one that stays; null: the backend's suggestion. */
  keep: string | null;
  /** The profile whose name, and whose title, the technician picked; null: the kept one's. */
  name: string | null;
  title: string | null;
}

/** Which side each value comes from, as `joinProfiles` takes it. */
export type JoinSides = Pick<JoinProfilesInput, 'displayNameFrom' | 'jobTitleFrom'>;

export const JOIN_FORM_CLASSES = 'flex flex-col gap-[var(--spacing-system-l)]';
interface JoinFormProps {
  pair: JoinPair;
  picks: JoinPicks;
  onPick: (picks: Partial<JoinPicks>) => void;
  isJoining: boolean;
  onJoin: (keep: JoinProfile, fold: JoinProfile, sides: JoinSides) => void;
  onCancel: () => void;
}

/** The pair as it was read: what the join gives and the choices it leaves, or why it cannot be joined (2.5, 2.9). */
export function JoinForm({ pair, picks, onPick, isJoining, onJoin, onCancel }: JoinFormProps) {
  const { first, second, suggestedKeepId, blockedBy } = pair;
  const keepId = keptProfileId({ firstId: first.id, secondId: second.id }, picks.keep, suggestedKeepId);
  const [keep, fold] = keepId === first.id ? [first, second] : [second, first];

  const blocked = joinBlockText(blockedBy, first, second);
  if (blocked) {
    return (
      <>
        <ModalV2Content className={JOIN_FORM_CLASSES}>
          <p className="text-ods-text-primary text-h4">{blocked}</p>
        </ModalV2Content>
        <JoinFooter onCancel={onCancel} />
      </>
    );
  }

  const nameRule = joinValueRule(ProfileField.DISPLAY_NAME, keep, fold);
  const titleRule = joinValueRule(ProfileField.JOB_TITLE, keep, fold);
  const fixedValues = fixedValuesText(nameRule, titleRule, [first, second]);

  return (
    <>
      <ModalV2Content className={JOIN_FORM_CLASSES}>
        <p className="text-ods-text-primary text-h4">{joinIntro(first, second)}</p>
        {picksKeptProfile(first, second) && (
          <Choice
            label="Join into"
            value={keepId}
            onChange={keepPick => onPick({ keep: keepPick })}
            disabled={isJoining}
            options={[
              { value: first.id, label: joinIntoOption(first, second) },
              { value: second.id, label: joinIntoOption(second, first) },
            ]}
          />
        )}
        {nameRule.kind === 'choice' && (
          <Choice
            label="Name"
            value={shownProfileId(nameRule, picks.name, keepId)}
            onChange={name => onPick({ name })}
            disabled={isJoining}
            options={[first, second].map(profile => ({ value: profile.id, label: profile.displayName }))}
          />
        )}
        {titleRule.kind === 'choice' && (
          <Choice
            label="Job title"
            value={shownProfileId(titleRule, picks.title, keepId)}
            onChange={title => onPick({ title })}
            disabled={isJoining}
            options={[first, second].map(profile => ({
              value: profile.id,
              label: profile.jobTitle?.trim() || 'No job title',
            }))}
          />
        )}
        {fixedValues && <p className={NOTE_CLASSES}>{fixedValues}</p>}
      </ModalV2Content>
      {/* Outside the part that scrolls: on a short screen the warning stays in view, right above Join. */}
      <p className={NOTE_CLASSES}>{JOIN_UNDO_TEXT}</p>
      <JoinFooter
        onCancel={onCancel}
        isJoining={isJoining}
        onJoin={() =>
          onJoin(keep, fold, {
            displayNameFrom: joinSide(nameRule, picks.name, fold.id),
            jobTitleFrom: joinSide(titleRule, picks.title, fold.id),
          })
        }
      />
    </>
  );
}
