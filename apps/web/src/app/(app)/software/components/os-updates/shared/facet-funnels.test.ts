import { describe, expect, it } from 'vitest';
import { customerFunnel, statusFunnel } from './facet-funnels';

const statuses = [
  { value: 'NOT_INSTALLED', label: 'NOT_INSTALLED', count: 2 },
  { value: 'INSTALLED', label: 'INSTALLED', count: 0 },
  { value: 'FAILED', label: 'FAILED', count: 0 },
];

describe('statusFunnel', () => {
  it('offers the statuses something has, worded as the tags', () => {
    expect(statusFunnel(statuses, []).options).toEqual([
      { id: 'NOT_INSTALLED', value: 'NOT_INSTALLED', label: 'Not installed', count: 2 },
    ]);
  });

  it('keeps a ticked status that nothing has any more, so it can be unticked', () => {
    expect(statusFunnel(statuses, ['FAILED']).options.map(option => option.value)).toEqual(['NOT_INSTALLED', 'FAILED']);
  });
});

describe('customerFunnel', () => {
  it("offers the facet's organizations by name", () => {
    expect(customerFunnel([{ value: 'org-1', label: 'Harbor Logistics', count: 3 }]).options).toEqual([
      { id: 'org-1', value: 'org-1', label: 'Harbor Logistics', count: 3 },
    ]);
  });
});
