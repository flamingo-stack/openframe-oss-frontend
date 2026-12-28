'use client';

import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { AccessLevel } from '@/generated/schema-enums';
import type { EditorSection } from '../hooks/use-roles';
import { brokenDependencies, type Levels, type LevelRules, levelOf } from '../utils/level-rules';
import { dependencyInWords, groupLabel } from '../utils/level-words';
import type { RoleRecord } from '../utils/role-record';
import { LEVEL_COLUMNS_CLASS } from './level-columns';
import { LevelRow } from './level-row';

interface RoleLevelsProps {
  sections: readonly EditorSection[];
  rules: LevelRules;
  /** As saved. */
  role: RoleRecord;
  /** As edited. */
  levels: Levels;
  /** The role it was copied from, while there is one. */
  template: RoleRecord | null;
  ownLevels: Levels;
  disabled: boolean;
  onChange: (area: string, level: AccessLevel) => void;
}

/** The role's level on every area, by section. */
export function RoleLevels({
  sections,
  rules,
  role,
  levels,
  template,
  ownLevels,
  disabled,
  onChange,
}: RoleLevelsProps) {
  const broken = brokenDependencies(levels, rules.dependencies);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      <div
        aria-hidden
        className={cn(LEVEL_COLUMNS_CLASS, 'hidden py-0 text-ods-text-secondary text-h5 content-lg:grid')}
      >
        <span>Area</span>
        <span>What this level allows</span>
        <span>Level</span>
      </div>
      {sections.map(({ group, areas }) => (
        <section key={group} aria-label={groupLabel(group)} className="flex flex-col gap-[var(--spacing-system-xs)]">
          <h3 className="text-ods-text-secondary text-h6">{groupLabel(group)}</h3>
          <div className="divide-y divide-ods-border overflow-hidden rounded-md border border-ods-border bg-ods-card">
            {areas.map(area => {
              const level = levelOf(levels, area);
              return (
                <LevelRow
                  key={area}
                  area={area}
                  level={level}
                  levels={rules.levelsOf(area)}
                  ownLevel={levelOf(ownLevels, area)}
                  isChanged={level !== levelOf(role.levels, area)}
                  differsFrom={template && level !== levelOf(template.levels, area) ? template.name : null}
                  problems={broken.filter(dependency => dependency.area === area).map(dependencyInWords)}
                  disabled={disabled}
                  onChange={next => onChange(area, next)}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
