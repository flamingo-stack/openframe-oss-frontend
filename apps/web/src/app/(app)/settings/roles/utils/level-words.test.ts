import { describe, expect, it } from 'vitest';
import { AccessArea, AccessAreaGroup } from '@/generated/schema-enums';
import { dependencyInWords, groupLabel, movedInWords, whatLevelAllows } from './level-words';
import { LOADING_DATA } from './loading-form';

const needsDevices = { area: 'MONITORING', level: 'MANAGE', requiredArea: 'DEVICES', requiredLevel: 'VIEW' } as const;

describe('what a level allows', () => {
  it('has words for every level of every area the page draws', () => {
    const { sections, rules } = LOADING_DATA;
    const areas = sections.flatMap(section => section.areas);
    const silent = areas.flatMap(area =>
      rules
        .levelsOf(area)
        .filter(level => !whatLevelAllows(area, level))
        .map(level => `${area} ${level}`),
    );
    expect(silent).toEqual([]);
    // The loading form draws what this build knows: every area, in every section.
    expect([...areas].sort()).toEqual(Object.values(AccessArea).sort());
    expect(sections.map(({ group }) => group).sort()).toEqual(Object.values(AccessAreaGroup).sort());
  });

  it('keeps "only Owner and Admin" for the Fleet proxy: sessions are open to every role with the level', () => {
    const adminOnly = Object.values(AccessArea).filter(area =>
      whatLevelAllows(area, 'MANAGE')?.includes('only Owner and Admin'),
    );
    expect(adminOnly).toEqual(['MONITORING']);
  });

  it('is "No access" at None; nothing is made up for an area or a level of a newer backend', () => {
    expect(whatLevelAllows('DEVICES', 'NONE')).toBe('No access');
    expect(whatLevelAllows('UNATTENDED_ACCESS', 'VIEW')).toBeUndefined();
    expect(whatLevelAllows('AUDIT_LOG', 'MANAGE')).toBeUndefined();
    expect(whatLevelAllows('SPACESHIPS', 'MANAGE')).toBeUndefined();
    expect(groupLabel('SERVICE_DESK')).toBe('Service desk');
    expect(groupLabel('OUTER_SPACE')).toBe('Outer space');
  });
});

describe('what one change moved', () => {
  it('one level: which, and why', () => {
    expect(dependencyInWords(needsDevices)).toBe('Monitoring at Manage needs Devices at View');
    expect(movedInWords([{ area: 'MONITORING', level: 'VIEW', because: needsDevices }])).toEqual({
      title: 'Monitoring set to View',
      description: 'Monitoring at Manage needs Devices at View.',
    });
  });

  it('several: each; none: no toast', () => {
    expect(
      movedInWords([
        { area: 'MONITORING', level: 'VIEW', because: needsDevices },
        { area: 'SOFTWARE', level: 'VIEW', because: { ...needsDevices, area: 'SOFTWARE' } },
      ]),
    ).toEqual({ title: '2 more levels changed', description: 'Monitoring set to View, Software set to View.' });
    expect(movedInWords([])).toBeNull();
  });
});
