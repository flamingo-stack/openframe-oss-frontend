/** The grouped Incidents list's funnels, between the URL's params and the table's column filters. */
import { describe, expect, it } from 'vitest';
import {
  AFFECTED_TYPE_OPTIONS,
  fromColumnFilters,
  fromFilterGroups,
  SEVERITY_OPTIONS,
  toColumnFilters,
  TYPE_OPTIONS,
} from './incident-groups-filters';

const NONE = { type: [], severity: [], status: [], affectedType: [], organizationId: [] };

describe('the grouped list funnels', () => {
  it('a funnel with nothing chosen has no column filter', () => {
    expect(toColumnFilters({ ...NONE, severity: ['HIGH'] })).toEqual([{ id: 'severity', value: ['HIGH'] }]);
  });

  it('reads the column filters back, a missing funnel empty', () => {
    expect(fromColumnFilters([{ id: 'status', value: ['NEW', 'ACKNOWLEDGED'] }])).toEqual({
      ...NONE,
      status: ['NEW', 'ACKNOWLEDGED'],
    });
  });

  it('round-trips every funnel', () => {
    const filters = {
      type: ['SECURITY'],
      severity: ['CRITICAL', 'HIGH'],
      status: ['NEW'],
      affectedType: ['DEVICE', 'USER'],
      organizationId: ['org-1'],
    };
    expect(fromColumnFilters(toColumnFilters(filters))).toEqual(filters);
  });

  it('ignores a value that is not a list and a filter that is not a funnel', () => {
    expect(
      fromColumnFilters([
        { id: 'type', value: 'SECURITY' },
        { id: 'assigneeId', value: ['u-1'] },
      ]),
    ).toEqual(NONE);
  });

  it('holds the Affected funnel types as they are and its customers under the Customer section', () => {
    expect(toColumnFilters({ ...NONE, affectedType: ['DEVICE'], organizationId: ['org-1', 'org-2'] })).toEqual([
      { id: 'affected', value: ['DEVICE', 'organizationId:org-1', 'organizationId:org-2'] },
    ]);
    expect(fromColumnFilters([{ id: 'affected', value: ['organizationId:org-2', 'CLOUD_TENANT'] }])).toEqual({
      ...NONE,
      affectedType: ['CLOUD_TENANT'],
      organizationId: ['org-2'],
    });
  });

  it("reads the narrow layout's filter sheet by the params' names, a missing group empty", () => {
    expect(fromFilterGroups({ affectedType: ['USER'], organizationId: ['org-1'], severity: undefined })).toEqual({
      ...NONE,
      affectedType: ['USER'],
      organizationId: ['org-1'],
    });
  });

  it('offers the three entity types, the device first', () => {
    expect(AFFECTED_TYPE_OPTIONS.map(option => option.label)).toEqual(['Device', 'User', 'Cloud tenant']);
  });

  it('offers every severity and category with its label and no count', () => {
    expect(SEVERITY_OPTIONS.map(option => option.value)).toEqual(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']);
    expect(TYPE_OPTIONS.every(option => option.label.length > 0 && !('count' in option))).toBe(true);
  });
});
