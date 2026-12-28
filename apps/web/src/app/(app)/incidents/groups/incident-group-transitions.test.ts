/** What a grouped incident offers from each status: the group mutations' own rules (`schema.graphql`). */
import { describe, expect, it } from 'vitest';
import { InsightStatus } from '@/generated/schema-enums';
import { groupTransitionsFrom, isOpenGroupStatus } from './incident-group-transitions';

describe('the moves a grouped incident takes', () => {
  it('a new incident can be acknowledged, snoozed or resolved', () => {
    expect(groupTransitionsFrom(InsightStatus.NEW)).toEqual([
      InsightStatus.ACKNOWLEDGED,
      InsightStatus.SNOOZED,
      InsightStatus.RESOLVED,
    ]);
  });

  it('an acknowledged incident can only be resolved: snooze takes a new one', () => {
    expect(groupTransitionsFrom(InsightStatus.ACKNOWLEDGED)).toEqual([InsightStatus.RESOLVED]);
  });

  it('a snoozed incident can be acknowledged or resolved', () => {
    expect(groupTransitionsFrom(InsightStatus.SNOOZED)).toEqual([InsightStatus.ACKNOWLEDGED, InsightStatus.RESOLVED]);
  });

  it('a resolved or archived incident has no way back: the API has no reopen', () => {
    expect(groupTransitionsFrom(InsightStatus.RESOLVED)).toEqual([]);
    expect(groupTransitionsFrom(InsightStatus.ARCHIVED)).toEqual([]);
    expect(isOpenGroupStatus(InsightStatus.RESOLVED)).toBe(false);
    expect(isOpenGroupStatus(InsightStatus.SNOOZED)).toBe(true);
  });
});
