import { describe, expect, it } from 'vitest';
import type { AccessLevel } from '@/generated/schema-enums';
import { brokenDependencies, type LevelDependency, type LevelRules, type Levels, setLevel } from './level-rules';

const needs = (
  area: string,
  level: AccessLevel,
  requiredArea: string,
  requiredLevel: AccessLevel,
): LevelDependency => ({
  area,
  level,
  requiredArea,
  requiredLevel,
});

/** The backend's catalogue, as it is today. */
const rules: LevelRules = {
  dependencies: [
    needs('SCRIPT_RUNS', 'MANAGE', 'DEVICES', 'VIEW'),
    needs('SOFTWARE', 'MANAGE', 'DEVICES', 'VIEW'),
    needs('MONITORING', 'MANAGE', 'DEVICES', 'VIEW'),
    needs('REMOTE_SESSIONS', 'VIEW', 'DEVICES', 'VIEW'),
    needs('UNATTENDED_ACCESS', 'MANAGE', 'REMOTE_SESSIONS', 'MANAGE'),
    needs('CLOUD_TENANTS', 'MANAGE', 'CUSTOMERS', 'VIEW'),
  ],
  levelsOf: area => (area === 'UNATTENDED_ACCESS' ? ['NONE', 'MANAGE'] : ['NONE', 'VIEW', 'MANAGE']),
};

const change = (levels: Levels, area: string, level: AccessLevel) => {
  const { levels: next, moved } = setLevel(levels, area, level, rules);
  return { next, moved: moved.map(({ area: name, level: to }) => `${name} ${to}`) };
};

describe('raising a level', () => {
  it('raises what it needs, step by step', () => {
    const { next, moved } = change({}, 'UNATTENDED_ACCESS', 'MANAGE');
    expect(next).toEqual({ UNATTENDED_ACCESS: 'MANAGE', REMOTE_SESSIONS: 'MANAGE', DEVICES: 'VIEW' });
    expect(moved).toEqual(['REMOTE_SESSIONS MANAGE', 'DEVICES VIEW']);
  });

  it('leaves a level that is enough already, or higher', () => {
    expect(change({ DEVICES: 'MANAGE' }, 'MONITORING', 'MANAGE')).toEqual({
      next: { DEVICES: 'MANAGE', MONITORING: 'MANAGE' },
      moved: [],
    });
  });

  it('moves nothing for a level that needs nothing', () => {
    expect(change({}, 'MONITORING', 'VIEW').moved).toEqual([]);
  });

  it('names the dependency that moved each', () => {
    const { moved } = setLevel({}, 'UNATTENDED_ACCESS', 'MANAGE', rules);
    expect(moved.map(({ because }) => because.area)).toEqual(['UNATTENDED_ACCESS', 'REMOTE_SESSIONS']);
  });
});

describe('lowering a level', () => {
  const technician: Levels = {
    DEVICES: 'MANAGE',
    REMOTE_SESSIONS: 'MANAGE',
    UNATTENDED_ACCESS: 'MANAGE',
    SOFTWARE: 'MANAGE',
    MONITORING: 'MANAGE',
    SCRIPT_RUNS: 'VIEW',
    TICKETS: 'MANAGE',
  };

  it('lowers what needed it, to the highest level still allowed', () => {
    const { next, moved } = change(technician, 'DEVICES', 'NONE');
    expect(next).toEqual({
      ...technician,
      DEVICES: 'NONE',
      REMOTE_SESSIONS: 'NONE',
      UNATTENDED_ACCESS: 'NONE',
      SOFTWARE: 'VIEW',
      MONITORING: 'VIEW',
    });
    expect(moved).toEqual(['SOFTWARE VIEW', 'MONITORING VIEW', 'REMOTE_SESSIONS NONE', 'UNATTENDED_ACCESS NONE']);
  });

  it('skips a level the area does not have: Unattended access has no View', () => {
    expect(change(technician, 'REMOTE_SESSIONS', 'VIEW').next).toMatchObject({
      REMOTE_SESSIONS: 'VIEW',
      UNATTENDED_ACCESS: 'NONE',
      DEVICES: 'MANAGE',
    });
  });

  it('moves nothing while what is left is enough', () => {
    expect(change(technician, 'DEVICES', 'VIEW').moved).toEqual([]);
  });
});

describe('levels that break a dependency', () => {
  it('are named, whatever the role has beside them', () => {
    expect(brokenDependencies({ MONITORING: 'MANAGE', DEVICES: 'NONE' }, rules.dependencies)).toEqual([
      needs('MONITORING', 'MANAGE', 'DEVICES', 'VIEW'),
    ]);
    expect(brokenDependencies({ MONITORING: 'VIEW' }, rules.dependencies)).toEqual([]);
  });

  it('are not touched by a change elsewhere', () => {
    const broken: Levels = { MONITORING: 'MANAGE', DEVICES: 'NONE' };
    expect(change(broken, 'CLOUD_TENANTS', 'MANAGE')).toEqual({
      next: { ...broken, CLOUD_TENANTS: 'MANAGE', CUSTOMERS: 'VIEW' },
      moved: ['CUSTOMERS VIEW'],
    });
  });
});
