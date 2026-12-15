import type { DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import { describe, expect, it, vi } from 'vitest';

// Vitest runs no Relay Babel transform: the tag must not run.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => ({}) };
});

import { type DeviceFacetScope, deviceFacetScopeFilter, withDeviceFacetScope } from './use-device-facet-scope';

const FACETS: DeviceFilters = {
  statuses: [],
  connectivity: [],
  deviceTypes: [],
  osTypes: [],
  organizationIds: [],
  tagKeys: [{ key: 'env', value: 'prod', count: 0 }],
  filteredCount: 0,
  clientOutdated: [{ value: 'true', count: 0 }],
};

const SCOPE: DeviceFacetScope = {
  statuses: [{ value: 'MANAGED', count: 3 }],
  connectivity: [{ value: 'ONLINE', count: 3 }],
  osTypes: [{ value: 'WINDOWS', count: 3 }],
  organizationIds: [{ value: 'o1', label: 'Acme', count: 3 }],
};

describe('deviceFacetScopeFilter (CU-17tkuw6erma)', () => {
  it("is the Devices list's offered statuses with nothing locked", () => {
    expect(deviceFacetScopeFilter(undefined, undefined)).toEqual({ statuses: ['PENDING', 'MANAGED'] });
  });

  it("is a list's own status scope and what the host locks it to", () => {
    expect(deviceFacetScopeFilter(['PENDING_DELETION', 'DELETED'], { organizationIds: ['o1'] })).toEqual({
      statuses: ['PENDING_DELETION', 'DELETED'],
      organizationIds: ['o1'],
    });
  });
});

describe('withDeviceFacetScope (CU-17tkuw6erma)', () => {
  it('offers every scope value of the four funnels at 0 when a pick matches nothing', () => {
    expect(withDeviceFacetScope(FACETS, SCOPE)).toEqual({
      ...FACETS,
      statuses: [{ value: 'MANAGED', count: 0 }],
      connectivity: [{ value: 'ONLINE', count: 0 }],
      osTypes: [{ value: 'WINDOWS', count: 0 }],
      organizationIds: [{ value: 'o1', label: 'Acme', count: 0 }],
    });
  });

  it('keeps the counts of the facets on screen', () => {
    const facets = { ...FACETS, osTypes: [{ value: 'WINDOWS', count: 2 }] };
    expect(withDeviceFacetScope(facets, SCOPE).osTypes).toEqual([{ value: 'WINDOWS', count: 2 }]);
  });

  it('leaves tags, the Agent version and the count alone', () => {
    const merged = withDeviceFacetScope(FACETS, SCOPE);
    expect(merged.tagKeys).toBe(FACETS.tagKeys);
    expect(merged.clientOutdated).toBe(FACETS.clientOutdated);
    expect(merged.filteredCount).toBe(0);
  });

  it('is the facets themselves until the scope answers', () => {
    expect(withDeviceFacetScope(FACETS, undefined)).toBe(FACETS);
  });

  it('adds no Connectivity group to a backend without one', () => {
    const { connectivity: _none, ...withoutConnectivity } = FACETS;
    expect(withDeviceFacetScope(withoutConnectivity, SCOPE).connectivity).toBeUndefined();
  });
});
