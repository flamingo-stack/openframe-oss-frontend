import type { AccessLevel } from '@/generated/schema-enums';

/**
 * How the levels of a role hang together (RBAC, CU-17tkuw6b73y). What needs what comes from the backend's catalogue,
 * which refuses a role that breaks it (`LEVEL_DEPENDENCY`); here a change of one level moves the others with it.
 */

/** A role's level per area, by the area's name in the backend. An area left out is None. */
export type Levels = Readonly<Record<string, AccessLevel>>;

/** `area` at `level` or above needs `requiredArea` at `requiredLevel` or above. */
export interface LevelDependency {
  area: string;
  level: AccessLevel;
  requiredArea: string;
  requiredLevel: AccessLevel;
}

const RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, MANAGE: 2 };

export function levelOf(levels: Levels, area: string): AccessLevel {
  return levels[area] ?? 'NONE';
}

/** Is `level` at `needed` or above? */
export function reaches(level: AccessLevel, needed: AccessLevel): boolean {
  return RANK[level] >= RANK[needed];
}

/** `level` on the area needs something else to be at a level too. */
function applies(dependency: LevelDependency, levels: Levels): boolean {
  return reaches(levelOf(levels, dependency.area), dependency.level);
}

function isMet(dependency: LevelDependency, levels: Levels): boolean {
  return reaches(levelOf(levels, dependency.requiredArea), dependency.requiredLevel);
}

/** The dependencies these levels break: the backend refuses to save them. */
export function brokenDependencies(levels: Levels, dependencies: readonly LevelDependency[]): LevelDependency[] {
  return dependencies.filter(dependency => applies(dependency, levels) && !isMet(dependency, levels));
}

/** An area another one's change moved. */
export interface MovedLevel {
  area: string;
  level: AccessLevel;
  because: LevelDependency;
}

export interface LevelRules {
  dependencies: readonly LevelDependency[];
  /** The levels a role may have on an area, lowest first. */
  levelsOf: (area: string) => readonly AccessLevel[];
}

/**
 * Sets one level and moves what hangs on it. Raising raises what the new level needs; lowering lowers what needed the
 * old one, to the highest level that is still allowed. Step by step: Unattended access needs Remote sessions, which
 * need Devices. A dependency broken elsewhere (someone else's change under the edits) is not touched.
 */
export function setLevel(
  levels: Levels,
  area: string,
  level: AccessLevel,
  { dependencies, levelsOf }: LevelRules,
): { levels: Levels; moved: MovedLevel[] } {
  const next: Record<string, AccessLevel> = { ...levels, [area]: level };
  const moved = new Map<string, MovedLevel>();
  const move = (movedArea: string, to: AccessLevel, because: LevelDependency) => {
    next[movedArea] = to;
    moved.set(movedArea, { area: movedArea, level: to, because });
  };

  const raiseNeeds = (from: string) => {
    for (const dependency of dependencies) {
      if (dependency.area !== from || !applies(dependency, next) || isMet(dependency, next)) continue;
      move(dependency.requiredArea, dependency.requiredLevel, dependency);
      raiseNeeds(dependency.requiredArea);
    }
  };
  const lowerDependents = (from: string) => {
    for (const dependency of dependencies) {
      if (dependency.requiredArea !== from || !applies(dependency, next) || isMet(dependency, next)) continue;
      const allowed = levelsOf(dependency.area).filter(offered => !reaches(offered, dependency.level));
      move(dependency.area, allowed.at(-1) ?? 'NONE', dependency);
      lowerDependents(dependency.area);
    }
  };

  if (reaches(level, levelOf(levels, area))) raiseNeeds(area);
  else lowerDependents(area);
  return { levels: next, moved: [...moved.values()] };
}
