/**
 * What an empty Devices list draws, and what its auto-refresh tick reads (CU-17tkuw6edqb): a tenant whose only devices
 * are PENDING gets the pending state, never "No devices connected", and a page left open on an empty list sees its
 * first device arrive.
 */

import { describe, expect, it, vi } from 'vitest';
import { devicesEmptyView, pendingDeviceCount, refreshWithFacets } from './devices-empty-view';

const facets = (...statuses: [string, number][]) => ({
  statuses: statuses.map(([value, count]) => ({ value, label: value, count })),
});

describe('pendingDeviceCount', () => {
  it('reads the PENDING option of the status facet', () => {
    expect(pendingDeviceCount(facets(['MANAGED', 3], ['PENDING', 2]))).toBe(2);
  });

  it('is 0 with no PENDING option', () => {
    expect(pendingDeviceCount(facets(['MANAGED', 3]))).toBe(0);
    expect(pendingDeviceCount(facets())).toBe(0);
  });

  it('is unknown when the facet query failed', () => {
    expect(pendingDeviceCount(null)).toBeNull();
  });
});

describe('devicesEmptyView', () => {
  it('is the pending state on a pristine empty list with PENDING devices, where the host draws one', () => {
    expect(devicesEmptyView(true, 2, true)).toBe('pending');
  });

  it('is the empty state with no PENDING devices, with the count unknown, or where the host draws no pending state', () => {
    expect(devicesEmptyView(true, 0, true)).toBe('empty');
    expect(devicesEmptyView(true, null, true)).toBe('empty');
    expect(devicesEmptyView(true, 2, false)).toBe('empty');
  });

  it('is the list on a list that is not pristine and empty (rows, a search, a filter, a later page)', () => {
    expect(devicesEmptyView(false, 2, true)).toBe('list');
    expect(devicesEmptyView(false, 0, true)).toBe('list');
  });
});

describe('refreshWithFacets', () => {
  it('reads the page and the facets on a tick of an empty page', async () => {
    const page = vi.fn(async () => undefined);
    const facetsRefetch = vi.fn(async () => undefined);
    await refreshWithFacets({ rowCount: 0, refetch: page }, facetsRefetch)();
    expect(page).toHaveBeenCalledTimes(1);
    expect(facetsRefetch).toHaveBeenCalledTimes(1);
  });

  it('reads only the page on a tick of a page with rows', async () => {
    const page = vi.fn(async () => undefined);
    const facetsRefetch = vi.fn(async () => undefined);
    await refreshWithFacets({ rowCount: 5, refetch: page }, facetsRefetch)();
    expect(page).toHaveBeenCalledTimes(1);
    expect(facetsRefetch).not.toHaveBeenCalled();
  });
});
