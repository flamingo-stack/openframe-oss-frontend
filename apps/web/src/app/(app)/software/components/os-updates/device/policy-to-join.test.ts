import { describe, expect, it, vi } from 'vitest';
import { OsProductType } from '@/generated/schema-enums';
import { storedPolicy } from '../policy/os-policy-fixture';
import { policyToJoin } from './policy-to-join';

vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

const everyCustomer = storedPolicy({ id: 'all', organizationIds: [] });
const ofCustomer = storedPolicy({ id: 'org-1', organizationIds: ['org-1'] });
const servers = storedPolicy({ id: 'servers', organizationIds: [], osProductType: OsProductType.SERVER });

describe('policyToJoin', () => {
  it("prefers the device's customer over every customer", () => {
    expect(policyToJoin([everyCustomer, ofCustomer], OsProductType.WORKSTATION, 'org-1')?.id).toBe('org-1');
  });

  it('falls back to a policy for every customer', () => {
    expect(policyToJoin([ofCustomer, everyCustomer], OsProductType.WORKSTATION, 'org-2')?.id).toBe('all');
    expect(policyToJoin([ofCustomer, everyCustomer], OsProductType.WORKSTATION, null)?.id).toBe('all');
  });

  it("takes only policies of the device's type", () => {
    expect(policyToJoin([servers], OsProductType.WORKSTATION, null)).toBeNull();
    expect(policyToJoin([everyCustomer, servers], OsProductType.SERVER, null)?.id).toBe('servers');
  });

  it('has none for a device of no known type', () => {
    expect(policyToJoin([everyCustomer], null, null)).toBeNull();
  });
});
