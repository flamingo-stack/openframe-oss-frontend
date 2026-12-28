/**
 * The filter button counts the filter groups applied in the Filter Tickets modal, so a filtered board or table
 * does not look like the full one. Search and tags are drawn beside the button and are not counted.
 */

import { describe, expect, it } from 'vitest';
import { countModalFilters } from './count-modal-filters';

describe('countModalFilters', () => {
  it('counts nothing when no filter is applied', () => {
    expect(countModalFilters({})).toBe(0);
    expect(
      countModalFilters({ organizationIds: [], assigneeIds: [], unreadOnly: false, activity: [], status: [] }),
    ).toBe(0);
  });

  it.each([
    ['customer', { organizationIds: ['o-1'] }],
    ['assignee', { assigneeIds: ['u-1'] }],
    ['new messages only', { unreadOnly: true }],
    ['activity', { activity: ['STALE'] }],
    ['status', { status: ['s-1'] }],
  ])('counts the %s filter as one group', (_, filters) => {
    expect(countModalFilters(filters)).toBe(1);
  });

  it('counts groups, not the values in them', () => {
    expect(
      countModalFilters({
        organizationIds: ['o-1', 'o-2'],
        assigneeIds: ['u-1', 'u-2', 'u-3'],
        unreadOnly: true,
        activity: ['ACTIVE', 'STALE'],
        status: ['s-1', 's-2'],
      }),
    ).toBe(5);
  });
});
