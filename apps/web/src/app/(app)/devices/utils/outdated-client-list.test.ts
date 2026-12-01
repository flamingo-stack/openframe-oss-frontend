import { describe, expect, it } from 'vitest';
import {
  agentVersionNarrowing,
  DEFAULT_DEVICE_LIST_SORT,
  parseDeviceListSort,
  readAgentVersionParams,
} from './outdated-client-list';

describe('readAgentVersionParams', () => {
  it("reads an old address's ?statuses=OUTDATED as the Outdated pick, out of the statuses", () => {
    expect(readAgentVersionParams(['MANAGED', 'OUTDATED'], [])).toEqual({
      statuses: ['MANAGED'],
      agentVersion: ['OUTDATED'],
    });
    expect(readAgentVersionParams(['OUTDATED'], ['OUTDATED'])).toEqual({ statuses: [], agentVersion: ['OUTDATED'] });
  });

  it("keeps the address's own agentVersion and statuses as they are", () => {
    expect(readAgentVersionParams(['PENDING'], ['UP_TO_DATE'])).toEqual({
      statuses: ['PENDING'],
      agentVersion: ['UP_TO_DATE'],
    });
    expect(readAgentVersionParams([], [])).toEqual({ statuses: [], agentVersion: [] });
  });

  it('drops an agentVersion value that is no option: it would narrow nothing yet read as an applied filter', () => {
    expect(readAgentVersionParams([], ['STALE', 'UP_TO_DATE'])).toEqual({ statuses: [], agentVersion: ['UP_TO_DATE'] });
  });
});

describe('agentVersionNarrowing', () => {
  const defaults = ['MANAGED', 'PENDING_DELETION'];

  it('asks for the picks, else the defaults, and no clientOutdated without an agent version pick', () => {
    expect(agentVersionNarrowing([], [], defaults, 'lifecycle')).toEqual({
      statuses: defaults,
      facetStatuses: ['MANAGED'],
    });
    expect(agentVersionNarrowing(['PENDING'], [], defaults, 'lifecycle').statuses).toEqual(['PENDING']);
  });

  it('lists no pending-deletion device for Outdated, which would show no mark (CU-17tkuw6ax0v)', () => {
    expect(agentVersionNarrowing([], ['OUTDATED'], defaults, 'lifecycle')).toEqual({
      statuses: ['MANAGED'],
      clientOutdated: true,
      facetStatuses: ['MANAGED'],
    });
  });

  it('narrows Up to date the same way, so the two counts are taken under one set of statuses', () => {
    expect(agentVersionNarrowing(['PENDING', 'PENDING_DELETION'], ['UP_TO_DATE'], defaults, 'lifecycle')).toEqual({
      statuses: ['PENDING'],
      clientOutdated: false,
      facetStatuses: ['PENDING'],
    });
  });

  it('sends no clientOutdated with both sides picked, but lists only what they count: the counts add up to the list', () => {
    expect(agentVersionNarrowing([], ['OUTDATED', 'UP_TO_DATE'], defaults, 'lifecycle')).toEqual({
      statuses: ['MANAGED'],
      facetStatuses: ['MANAGED'],
    });
  });

  it('keeps Pending deletion when it is the only pick: an empty list would ask for every status', () => {
    expect(agentVersionNarrowing(['PENDING_DELETION'], ['OUTDATED'], defaults, 'lifecycle').statuses).toEqual([
      'PENDING_DELETION',
    ]);
  });

  it('keeps every status in the legacy display, which tags an outdated pending-deletion device OUTDATED', () => {
    expect(agentVersionNarrowing([], ['OUTDATED'], defaults, 'legacy')).toEqual({
      statuses: defaults,
      clientOutdated: true,
      facetStatuses: defaults,
    });
  });
});

describe('parseDeviceListSort', () => {
  it('puts outdated clients first for clientOutdated, and is online-first for anything else', () => {
    expect(parseDeviceListSort('clientOutdated')).toEqual({ field: 'clientOutdated', direction: 'DESC' });
    for (const value of ['', 'status', 'hostname', null, undefined]) {
      expect(parseDeviceListSort(value)).toEqual(DEFAULT_DEVICE_LIST_SORT);
    }
  });
});
