'use client';

import { TabSelector, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useId } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { AccessLevel } from '@/generated/schema-enums';
import { areaLabel, levelLabel } from '@/lib/access';
import { knownValue } from '@/lib/exhaustive-map';
import { reaches } from '../utils/level-rules';
import { whatLevelAllows } from '../utils/level-words';
import { LEVEL_COLUMNS_CLASS } from './level-columns';

interface LevelRowProps {
  area: string;
  level: AccessLevel;
  /** The levels a role may have here. */
  levels: readonly AccessLevel[];
  /** The person's own: the highest they may give. */
  ownLevel: AccessLevel;
  /** Not as saved. */
  isChanged: boolean;
  /** The role this one was copied from, when its level here is another by now. */
  differsFrom: string | null;
  /** What this level needs and does not have ("Monitoring at Manage needs Devices at View"). */
  problems: readonly string[];
  /** The whole role is read-only, or being saved. */
  disabled: boolean;
  onChange: (level: AccessLevel) => void;
}

/** One area of a role: its level, and what that allows. */
export function LevelRow({
  area,
  level,
  levels,
  ownLevel,
  isChanged,
  differsFrom,
  problems,
  disabled,
  onChange,
}: LevelRowProps) {
  const loading = useLoadingScope();
  const wordsId = useId();
  const isLimited = !disabled && !loading && levels.some(offered => !reaches(ownLevel, offered));
  return (
    <div className={cn(LEVEL_COLUMNS_CLASS, 'items-center', isChanged && 'bg-ods-warning-secondary')}>
      <div className="flex min-w-0 flex-col">
        <span className="text-ods-text-primary text-h4">{areaLabel(area)}</span>
        {differsFrom && <span className="text-ods-warning text-h6">Differs from the {differsFrom} template</span>}
      </div>
      <div
        id={wordsId}
        className="flex min-w-0 flex-col text-ods-text-secondary text-h6 content-md:col-start-1 content-lg:col-start-2"
      >
        {loading ? (
          <LoadingLine type="h6" className="w-full max-w-64" />
        ) : (
          <>
            <span>{whatLevelAllows(area, level) ?? levelLabel(level)}</span>
            {problems.map(problem => (
              <span key={problem} className="text-ods-error">
                {problem}
              </span>
            ))}
            {isLimited && <span>Your own level here is {levelLabel(ownLevel)}: you cannot give more.</span>}
          </>
        )}
      </div>
      <div
        role="group"
        aria-label={areaLabel(area)}
        aria-describedby={wordsId}
        className="content-md:col-start-2 content-md:row-span-2 content-md:row-start-1 content-lg:col-start-3 content-lg:row-span-1"
      >
        <TabSelector
          value={loading ? '' : level}
          onValueChange={picked => {
            const next = knownValue(AccessLevel, picked);
            if (next && next !== level) onChange(next);
          }}
          // Each level is disabled, not the whole control: that one is also faded, too far to read the level off it.
          items={levels.map(offered => ({
            id: offered,
            label: levelLabel(offered),
            disabled: disabled || !reaches(ownLevel, offered),
          }))}
        />
      </div>
    </div>
  );
}
