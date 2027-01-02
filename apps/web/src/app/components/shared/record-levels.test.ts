import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import { recordLevels } from './record-levels';

const POLICY = routes.monitoring.policy(42);

/** The level of Edit Policy and Edit Query in the header's breadcrumbs (CU-17tkuw6dnq7). */
describe('recordLevels', () => {
  it("is the record's page, named by the record", () => {
    expect(recordLevels(POLICY, { name: 'Disk encryption' }, false)).toEqual([
      { label: 'Disk encryption', href: POLICY },
    ]);
  });

  it('is a bar while the record is read', () => {
    expect(recordLevels(POLICY, null, true)).toEqual([{ label: '', href: POLICY, loading: true }]);
  });

  it('is left out for a record that could not be read', () => {
    expect(recordLevels(POLICY, null, false)).toEqual([]);
  });

  it('is left out for a new record, which has no page yet', () => {
    expect(recordLevels(null, { name: 'Draft' }, true)).toEqual([]);
  });
});
