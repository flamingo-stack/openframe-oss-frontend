import { describe, expect, it } from 'vitest';
import { AuditOutcome } from '@/generated/schema-enums';
import { auditChangeRows, auditNoChangesNote } from './audit-changes';

describe('auditChangeRows', () => {
  it('maps each changed field to field / before / after, in the stored order', () => {
    expect(
      auditChangeRows({
        statusId: { before: 'st-open', after: 'st-done' },
        assignedTo: { before: null, after: 'u-7' },
      }),
    ).toEqual([
      { field: 'statusId', before: 'st-open', after: 'st-done' },
      { field: 'assignedTo', before: '—', after: 'u-7' },
    ]);
  });

  it('writes numbers, booleans, lists and objects as text', () => {
    expect(
      auditChangeRows({
        retries: { before: 1, after: 3 },
        enabled: { before: true, after: false },
        tags: { before: ['a'], after: ['a', 'b'] },
        limits: { before: { cpu: 1 }, after: {} },
      }),
    ).toEqual([
      { field: 'retries', before: '1', after: '3' },
      { field: 'enabled', before: 'true', after: 'false' },
      { field: 'tags', before: '["a"]', after: '["a","b"]' },
      { field: 'limits', before: '{"cpu":1}', after: '{}' },
    ]);
  });

  it('leaves out a field whose value did not move', () => {
    expect(
      auditChangeRows({
        name: { before: 'Printer', after: 'Printer' },
        parentId: { before: null, after: undefined },
        tags: { before: ['a'], after: ['a'] },
        status: { before: 'ACTIVE', after: 'ARCHIVED' },
      }),
    ).toEqual([{ field: 'status', before: 'ACTIVE', after: 'ARCHIVED' }]);
  });

  it('reads an entry that is not a before/after pair as its new value', () => {
    expect(auditChangeRows({ note: 'edited' })).toEqual([{ field: 'note', before: '—', after: 'edited' }]);
  });

  it('parses the JSON text form, and has no rows for nothing or a non-object', () => {
    expect(auditChangeRows('{"status":{"before":"A","after":"B"}}')).toEqual([
      { field: 'status', before: 'A', after: 'B' },
    ]);
    expect(auditChangeRows(null)).toEqual([]);
    expect(auditChangeRows({})).toEqual([]);
    expect(auditChangeRows([{ before: 1, after: 2 }])).toEqual([]);
    expect(auditChangeRows('not json')).toEqual([]);
  });
});

describe('auditNoChangesNote', () => {
  it('says a create or a delete keeps its values in the record', () => {
    expect(auditNoChangesNote({ action: 'ticket.create', outcome: AuditOutcome.SUCCESS })).toEqual({
      title: 'No changes',
      description: 'A create carries no changes: its values are in the record itself.',
    });
    expect(auditNoChangesNote({ action: 'ai.base_rule.delete', outcome: AuditOutcome.SUCCESS }).description).toBe(
      'A delete carries no changes: its values are in the record itself.',
    );
  });

  it('says a refused or failed action changed nothing, before anything about its verb', () => {
    expect(auditNoChangesNote({ action: 'ticket.create', outcome: AuditOutcome.REFUSED }).description).toBe(
      'The action was refused, so nothing was changed.',
    );
    expect(auditNoChangesNote({ action: 'ticket.create', outcome: AuditOutcome.FAILURE }).description).toBe(
      'The action failed, so no change was recorded.',
    );
  });

  it('says no field changes are recorded for any other action', () => {
    expect(auditNoChangesNote({ action: 'ai.approval.approve', outcome: AuditOutcome.SUCCESS }).description).toBe(
      'No field changes are recorded for this action.',
    );
  });
});
