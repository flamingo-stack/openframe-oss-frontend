/** One details route for both kinds of incident: the id's own type says which page it opens. */
import { describe, expect, it } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { insightGroupGlobalId, isInsightGroupId } from './insight-group-route';

describe('the details route id', () => {
  it('names a grouped incident by its InsightGroup handle', () => {
    expect(isInsightGroupId('SW5zaWdodEdyb3VwOjZiMWZjNjIxMTY4NmM4NmJhOGQwMmJiYg')).toBe(true);
  });

  it('a finding or anything else is not a group', () => {
    expect(isInsightGroupId(toGlobalId('Insight', 'd702d6ea-fc78-3aaf-a127-1aa2cf2a7ea6'))).toBe(false);
    expect(isInsightGroupId('not-an-id')).toBe(false);
  });

  it("builds a finding's group handle from the raw group id it carries", () => {
    expect(insightGroupGlobalId('6b1fc6211686c86ba8d02bbb')).toBe('SW5zaWdodEdyb3VwOjZiMWZjNjIxMTY4NmM4NmJhOGQwMmJiYg');
  });
});
