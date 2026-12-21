import { describe, expect, it } from 'vitest';
import { visiblePolicies } from './os-policies-rows';

const policies = [
  { id: 'ws', osProductType: 'WORKSTATION', organizationIds: [], deviceCount: 30 },
  { id: 'srv', osProductType: 'SERVER', organizationIds: [], deviceCount: 4 },
  { id: 'acme', osProductType: 'WORKSTATION', organizationIds: ['acme'], deviceCount: 12 },
  { id: 'any', osProductType: null, organizationIds: ['beta'], deviceCount: 12 },
];
const ids = (list: readonly { id: string }[]) => list.map(row => row.id);
const none = { types: [], customers: [] };

describe('visiblePolicies', () => {
  it('filters by type, a policy of every type as Any', () => {
    expect(ids(visiblePolicies(policies, { ...none, types: ['WORKSTATION'] }, null))).toEqual(['ws', 'acme']);
    expect(ids(visiblePolicies(policies, { ...none, types: ['ANY'] }, null))).toEqual(['any']);
  });

  it("keeps the policies that cover a picked customer: theirs and every customer's", () => {
    expect(ids(visiblePolicies(policies, { ...none, customers: ['acme'] }, null))).toEqual(['ws', 'srv', 'acme']);
  });

  it('sorts by devices, ties in the list order', () => {
    expect(ids(visiblePolicies(policies, none, { id: 'devices', desc: true }))).toEqual(['ws', 'acme', 'any', 'srv']);
    expect(ids(visiblePolicies(policies, none, { id: 'devices', desc: false }))).toEqual(['srv', 'acme', 'any', 'ws']);
  });
});
