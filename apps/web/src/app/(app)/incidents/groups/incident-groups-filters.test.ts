/** The grouped Incidents list's funnels and sort, between the URL's params and the table's column filters. */
import { describe, expect, it } from 'vitest';
import {
  AFFECTED_TYPE_OPTIONS,
  fromColumnFilters,
  fromFilterGroups,
  groupFilterSheetGroups,
  groupSortClick,
  groupSortField,
  SEVERITY_OPTIONS,
  SOURCE_OPTIONS,
  toColumnFilters,
  TYPE_OPTIONS,
} from './incident-groups-filters';

const NONE = { type: [], source: [], severity: [], status: [], affectedType: [], organizationId: [] };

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
      source: ['CHECK_FAILED', 'OS_UPDATE_FAILED'],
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
    expect(
      fromFilterGroups({
        affectedType: ['USER'],
        organizationId: ['org-1'],
        source: ['PROFILE_FAILED'],
        severity: undefined,
      }),
    ).toEqual({
      ...NONE,
      affectedType: ['USER'],
      organizationId: ['org-1'],
      source: ['PROFILE_FAILED'],
    });
  });

  it('offers the three entity types, the device first', () => {
    expect(AFFECTED_TYPE_OPTIONS.map(option => option.label)).toEqual(['Device', 'User', 'Cloud tenant']);
  });

  it('offers the seven sources by their labels', () => {
    expect(SOURCE_OPTIONS.map(option => [option.value, option.label])).toEqual([
      ['CHECK_FAILED', 'Check'],
      ['ANOMALY', 'Anomaly'],
      ['POLICY_FAILED', 'Policy'],
      ['PROFILE_FAILED', 'MDM'],
      ['APP_UPDATE_FAILED', 'App update'],
      ['OS_UPDATE_FAILED', 'OS update'],
      ['CORRELATION', 'Correlation'],
    ]);
  });

  it('has a Source group in the narrow layout only with incident-source on', () => {
    const groups = (withSource: boolean) =>
      groupFilterSheetGroups({ affected: true, withSource, statusOptions: [], customerOptions: [] }).map(g => g.title);
    expect(groups(true)).toEqual(['Category', 'Affected', 'Source', 'Severity']);
    expect(groups(false)).toEqual(['Category', 'Affected', 'Severity']);
  });

  it('offers every severity and category with its label and no count', () => {
    expect(SEVERITY_OPTIONS.map(option => option.value)).toEqual(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']);
    expect(TYPE_OPTIONS.every(option => option.label.length > 0 && !('count' in option))).toBe(true);
  });
});

describe('the grouped list sort', () => {
  // The columns' ids (`GROUP_COLUMNS`); that module is not imported here, it brings the rows' Relay fragments along.
  const AFFECTED = 'affected';
  const DETECTED = 'detectedAt';

  it('orders by the affected count for ?sortBy=affected, only with incident-affected on', () => {
    expect(groupSortField('affected', true)).toBe('AFFECTED_COUNT');
    // A backend without the sort refuses the whole request: the flag off never sends it, whatever the URL says.
    expect(groupSortField('affected', false)).toBe('DETECTED_AT');
  });

  it('orders by when it was detected for no sortBy or an unknown one', () => {
    expect(groupSortField('', true)).toBe('DETECTED_AT');
    expect(groupSortField('severity', true)).toBe('DETECTED_AT');
  });

  it('flips the sorted column and keeps its sortBy', () => {
    expect(groupSortClick(AFFECTED, false, AFFECTED)).toEqual({ sortDir: 'asc' });
    expect(groupSortClick(AFFECTED, true, AFFECTED)).toEqual({ sortDir: 'desc' });
    expect(groupSortClick(DETECTED, true, DETECTED)).toEqual({ sortDir: 'desc' });
  });

  it('starts another column descending: Affected at the most affected, Detected at the newest', () => {
    expect(groupSortClick(DETECTED, true, AFFECTED)).toEqual({ sortBy: 'affected', sortDir: 'desc' });
    expect(groupSortClick(AFFECTED, true, DETECTED)).toEqual({ sortBy: '', sortDir: 'desc' });
  });
});
