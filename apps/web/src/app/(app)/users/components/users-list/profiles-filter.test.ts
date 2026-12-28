import { describe, expect, it } from 'vitest';
import { DEPROVISIONED_STATUS, LEFT_OUT_STATUS, pickStatuses, toProfileQuery } from './profiles-filter';
import type { UserSelections } from './users-filter';

const none: UserSelections = { customer: [], status: [], license: [] };

describe('pickStatuses', () => {
  it('keeps directory statuses ticked together', () => {
    expect(pickStatuses(['ACTIVE'], ['ACTIVE', 'SUSPENDED'])).toEqual(['ACTIVE', 'SUSPENDED']);
  });

  it('lets Left out stand alone: ticking it clears every other status', () => {
    expect(pickStatuses(['ACTIVE', 'SUSPENDED'], ['ACTIVE', 'SUSPENDED', LEFT_OUT_STATUS])).toEqual([LEFT_OUT_STATUS]);
  });

  it('lets Deprovisioned stand alone too', () => {
    expect(pickStatuses(['ACTIVE'], ['ACTIVE', DEPROVISIONED_STATUS])).toEqual([DEPROVISIONED_STATUS]);
    expect(pickStatuses([LEFT_OUT_STATUS], [LEFT_OUT_STATUS, DEPROVISIONED_STATUS])).toEqual([DEPROVISIONED_STATUS]);
  });

  it('clears a fixed option when a directory status is ticked after it', () => {
    expect(pickStatuses([LEFT_OUT_STATUS], [LEFT_OUT_STATUS, 'ACTIVE'])).toEqual(['ACTIVE']);
    expect(pickStatuses([DEPROVISIONED_STATUS], [DEPROVISIONED_STATUS, 'SUSPENDED'])).toEqual(['SUSPENDED']);
  });

  it('keeps what is left when a status is unticked', () => {
    expect(pickStatuses(['ACTIVE', 'SUSPENDED'], ['SUSPENDED'])).toEqual(['SUSPENDED']);
    expect(pickStatuses([LEFT_OUT_STATUS], [])).toEqual([]);
  });
});

describe('toProfileQuery', () => {
  it('is null when nothing is ticked, so the list reads unfiltered', () => {
    expect(toProfileQuery(none)).toBeNull();
  });

  it('sends directory statuses to profiles, dropping ones this build does not know', () => {
    expect(toProfileQuery({ ...none, status: ['SUSPENDED', 'ARCHIVED'] })).toEqual({
      list: 'profiles',
      filter: { statuses: ['SUSPENDED'] },
    });
    expect(toProfileQuery({ ...none, status: ['ARCHIVED'] })).toBeNull();
  });

  it('sends Deprovisioned as its own flag, not as a status', () => {
    expect(toProfileQuery({ ...none, status: [DEPROVISIONED_STATUS] })).toEqual({
      list: 'profiles',
      filter: { deprovisioned: true },
    });
  });

  it('switches to the Left out list, keeping the Customer and Licence funnels', () => {
    expect(toProfileQuery({ customer: ['o-1'], status: [LEFT_OUT_STATUS], license: ['sku-e3', 'NO_LICENSE'] })).toEqual(
      { list: 'leftOut', filter: { organizationIds: ['o-1'], skuIds: ['sku-e3'], noLicense: true } },
    );
    expect(toProfileQuery({ ...none, status: [LEFT_OUT_STATUS] })).toEqual({ list: 'leftOut', filter: {} });
  });

  it('sends customers and licences to profiles beside the statuses', () => {
    expect(toProfileQuery({ customer: ['o-1', 'o-2'], status: ['ACTIVE'], license: ['NO_LICENSE'] })).toEqual({
      list: 'profiles',
      filter: { organizationIds: ['o-1', 'o-2'], skuIds: [], noLicense: true, statuses: ['ACTIVE'] },
    });
  });
});
