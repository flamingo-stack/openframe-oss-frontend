import { describe, expect, it } from 'vitest';
import { policyFilterInput, policyTypeFunnel } from './os-policies-filter';

describe('policyFilterInput', () => {
  it('asks for every policy with nothing ticked, or with a type the backend has no name for', () => {
    expect(policyFilterInput([], [])).toBeNull();
    expect(policyFilterInput(['TOASTER'], [])).toBeNull();
  });

  it('asks for the policies of no device type as None, beside the picked types', () => {
    expect(policyFilterInput(['NONE'], [])).toEqual({ withoutOsProductType: true });
    expect(policyFilterInput(['SERVER', 'NONE'], [])).toEqual({
      osProductTypes: ['SERVER'],
      withoutOsProductType: true,
    });
  });

  it('asks for the policies that cover the picked customers', () => {
    expect(policyFilterInput([], ['org-1'])).toEqual({ organizationIds: ['org-1'] });
  });
});

describe('policyTypeFunnel', () => {
  it('offers the device types and None, counted by the backend', () => {
    const facets = {
      osProductTypes: [{ value: 'WORKSTATION', label: 'WORKSTATION', count: 2 }],
      withoutOsProductTypeCount: 1,
    };
    expect(policyTypeFunnel(facets).options).toEqual([
      { id: 'WORKSTATION', value: 'WORKSTATION', label: 'Workstations', count: 2 },
      { id: 'NONE', value: 'NONE', label: 'None', count: 1 },
    ]);
  });
});
