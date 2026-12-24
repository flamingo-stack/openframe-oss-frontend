'use client';

import { ModalV2Content, RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { JoinProfilesInput } from '@/__generated__/useJoinProfilesMutation.graphql';
import { ProfileField } from '@/generated/schema-enums';
import { Choice, NOTE_CLASSES, wrapLabels } from './join-choice';
import { JoinFooter } from './join-footer';
import { joinSide, joinValueRule, keptProfileId, shownProfileId } from './join-presentation';
import {
  blockedOption,
  fixedValuesText,
  type JoinMoves,
  type JoinProfile,
  joinBlockText,
  joinIntoLabel,
  joinIntoOption,
  joinIntro,
  joinLinksNote,
  joinMovesText,
  joinUndoText,
} from './join-texts';

/** What `joinPreview` answers for a pair, both ways round. */
export interface JoinPair {
  first: JoinProfile;
  second: JoinProfile;
  suggestedKeepId: string | null | undefined;
  /** Set: the pair cannot be joined, for this reason (`JoinBlock`). */
  blockedBy: string | null | undefined;
  /** What moves when the first profile stays, and when the second one does. */
  movesIntoFirst: JoinMoves;
  movesIntoSecond: JoinMoves;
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

/** The pair as it was read: the choices and what follows from them, or why it cannot be joined (2.5). */
export function JoinForm({ pair, picks, onPick, isJoining, onJoin, onCancel }: JoinFormProps) {
  const { first, second, suggestedKeepId, blockedBy } = pair;
  const keepId = keptProfileId({ firstId: first.id, secondId: second.id }, picks.keep, suggestedKeepId);
  const [keep, fold, moves] =
    keepId === first.id ? [first, second, pair.movesIntoFirst] : [second, first, pair.movesIntoSecond];

  const blocked = joinBlockText(blockedBy, first, second);
  if (blocked) {
    return (
      <>
        <ModalV2Content className={JOIN_FORM_CLASSES}>
          <p className="text-ods-text-primary text-h4">{blocked}</p>
          <RadioGroupBlock
            name="blocked-pair"
            aria-label="Join into"
            disabled
            value={keepId}
            options={wrapLabels([first, second].map(profile => ({ value: profile.id, ...blockedOption(profile) })))}
          />
        </ModalV2Content>
        <JoinFooter onCancel={onCancel} />
      </>
    );
  }

  const nameRule = joinValueRule(ProfileField.DISPLAY_NAME, keep, fold);
  const titleRule = joinValueRule(ProfileField.JOB_TITLE, keep, fold);
  const linksNote = joinLinksNote(first, second);
  const fixedValues = fixedValuesText(nameRule, titleRule, [first, second]);
  const keptName = shownProfileId(nameRule, picks.name, keepId) === first.id ? first.displayName : second.displayName;

  return (
    <>
      <ModalV2Content className={JOIN_FORM_CLASSES}>
        <p className="text-ods-text-primary text-h4">{joinIntro(first, second)}</p>
        {linksNote && <p className={NOTE_CLASSES}>{linksNote}</p>}
        <Choice
          label={joinIntoLabel(first, second, suggestedKeepId)}
          value={keepId}
          onChange={keepPick => onPick({ keep: keepPick })}
          disabled={isJoining}
          options={[
            { value: first.id, label: joinIntoOption(first, second) },
            { value: second.id, label: joinIntoOption(second, first) },
          ]}
        />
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
        <p className={NOTE_CLASSES}>{joinMovesText(keep, fold, moves)}</p>
      </ModalV2Content>
      {/* Outside the part that scrolls: on a short screen the warning stays in view, right above Join. */}
      <p className={NOTE_CLASSES}>{joinUndoText(keptName, keep, fold)}</p>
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
