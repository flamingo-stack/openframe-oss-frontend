import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import { editRecordColumnParents } from './use-edit-record-column-parents';

const POLICY = routes.monitoring.policy(42);

/** The level of Edit Policy and Edit Query in the header's breadcrumbs (CU-17tkuw6dnq7). */
describe('editRecordColumnParents', () => {
  it("is the record's page, named by the record", () => {
    expect(editRecordColumnParents(POLICY, { name: 'Disk encryption' }, false)).toEqual([
      { label: 'Disk encryption', href: POLICY },
    ]);
  });

  it('is a bar while the record is read', () => {
    expect(editRecordColumnParents(POLICY, null, true)).toEqual([{ label: '', href: POLICY, loading: true }]);
  });

  it('is left out for a record that could not be read', () => {
    expect(editRecordColumnParents(POLICY, null, false)).toEqual([]);
  });

  it('is left out for a new record, which has no page yet', () => {
    expect(editRecordColumnParents(null, { name: 'Draft' }, true)).toEqual([]);
  });
});
