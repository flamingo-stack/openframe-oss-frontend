'use client';

import { RadioGroup, RadioGroupItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { InfoCell } from '@/app/components/shared/info-cell';
import { DETAIL_CARD_CLASSES, DetailCell, RowDivider } from '../user-detail/detail-card';
import { type JoinMoveCounts, type JoinValueRule, moveLines, shownProfileId } from './join-presentation';

/** One value of the joined profile: a pick between the two, or the value that stays whatever is picked. */
export function ValueRow({
  label,
  rule,
  picked,
  keepId,
  fixedNote,
  onPick,
}: {
  label: string;
  rule: JoinValueRule;
  picked: string | null;
  keepId: string;
  fixedNote: string;
  onPick: (profileId: string) => void;
}) {
  if (rule.kind !== 'choice') {
    return (
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <InfoCell label={label} value={rule.value} />
        {rule.kind === 'fixed' && <span className="text-ods-text-secondary text-h6">{fixedNote}</span>}
      </div>
    );
  }
  const shown = shownProfileId(rule, picked, keepId);
  return (
    <fieldset className="flex flex-col gap-[var(--spacing-system-xs)]">
      <legend className="text-ods-text-secondary text-h6">{label}</legend>
      <RadioGroup value={shown} onValueChange={onPick} className="gap-[var(--spacing-system-xs)]">
        {rule.options.map(option => (
          <label key={option.profileId} className="flex cursor-pointer items-center gap-[var(--spacing-system-xs)]">
            <RadioGroupItem value={option.profileId} aria-label={`${label}: ${option.value ?? 'none'}`} />
            <span className="text-ods-text-primary text-h4">{option.value ?? 'None'}</span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

export function MovesCard({ moves, tense }: { moves: JoinMoveCounts; tense?: 'preview' | 'done' }) {
  const lines = moveLines(moves, tense);
  return (
    <div className={DETAIL_CARD_CLASSES}>
      {lines.map((line, index) => (
        <MoveCell key={line.key} label={line.label} value={line.value} divider={index > 0} />
      ))}
    </div>
  );
}

function MoveCell({ label, value, divider }: { label: string; value: string; divider: boolean }) {
  return (
    <>
      {divider && <RowDivider at="all" />}
      <DetailCell className="col-span-full">
        <InfoCell label={label} value={value} />
      </DetailCell>
    </>
  );
}
