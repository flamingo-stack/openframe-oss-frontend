import { describe, expect, it } from 'vitest';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { policyPickerRows } from './policy-picker-rows';

const device = (machineId: string) => ({ id: `node-${machineId}`, machineId }) as Device;
const ids = (devices: readonly Device[]) => devices.map(item => item.machineId);

// Stored: s1, s2, s3. The form dropped s3 and added a1; the server lists a1, a2 as assignable.
const available = { rows: [device('a1'), device('a2')], filteredCount: 7 };
const assigned = { rows: [device('s1'), device('s2'), device('s3')], filteredCount: 3 };
const picks = { machineIds: new Set(['s1', 's2', 'a1']), added: [device('a1')], dropped: [device('s3')] };

describe('policyPickerRows', () => {
  it('shows a pick on the half it now belongs to', () => {
    const rows = policyPickerRows(available, assigned, picks, false);
    expect(ids(rows.available)).toEqual(['s3', 'a1', 'a2']);
    expect(ids(rows.selected)).toEqual(['a1', 's1', 's2']);
  });

  it('counts the whole selection without narrowing, and the server totals beside the shown picks', () => {
    const rows = policyPickerRows(available, assigned, picks, false);
    expect(rows.selectedCount).toBe(3);
    expect(rows.availableCount).toBe(8);
  });

  it('under a search shows only the picks the server answered under it', () => {
    const narrowedAvailable = { rows: [device('a2')], filteredCount: 1 };
    const narrowedAssigned = { rows: [device('s1')], filteredCount: 1 };
    const rows = policyPickerRows(narrowedAvailable, narrowedAssigned, picks, true);
    expect(ids(rows.available)).toEqual(['a2']);
    expect(ids(rows.selected)).toEqual(['s1']);
    expect(rows.selectedCount).toBe(1);
  });

  it('keeps a dropped stored device on Available under a search that finds it', () => {
    const narrowedAssigned = { rows: [device('s3')], filteredCount: 1 };
    const rows = policyPickerRows({ rows: [], filteredCount: 0 }, narrowedAssigned, picks, true);
    expect(ids(rows.available)).toEqual(['s3']);
    expect(rows.selected).toEqual([]);
    expect(rows.selectedCount).toBe(0);
  });
});
