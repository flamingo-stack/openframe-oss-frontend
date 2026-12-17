/**
 * The event page's Changes block: a table of field, before and after for each changed field, in the app's table
 * layout (card rows with the `data-table-grid` flag off, the lib's grid table with it on); a note when nothing changed.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { auditEventChanges_event$key } from '@/__generated__/auditEventChanges_event.graphql';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import {
  gridColumnLines,
  gridColumns,
  gridRoot,
  setTableGridFlag,
  settingsGear,
  stubTableBrowserApis,
} from '@/app/components/shared/table-grid-flag.fixtures';
import { AuditOutcome } from '@/generated/schema-enums';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of; a fragment read hands back the
// record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
}));

import { AuditChangesBlock } from './audit-event-changes';

const event = (changes: unknown): auditEventChanges_event$key =>
  ({ action: 'ticket.update', outcome: AuditOutcome.SUCCESS, changes }) as unknown as auditEventChanges_event$key;

const CHANGED = event({
  statusId: { before: 'st-open', after: 'st-done' },
  assignedTo: { before: null, after: 'u-7' },
  title: { before: 'Same', after: 'Same' },
});

beforeAll(stubTableBrowserApis);

afterEach(unmountAll);

describe('AuditChangesBlock', () => {
  it('lists each changed field with its value before and after, as card rows with the flag off', () => {
    setTableGridFlag('off');
    const { container } = mount(<AuditChangesBlock eventRef={CHANGED} />);
    expect(gridRoot(container)).toBeNull();
    expect(container.querySelector('table')).toBeNull();
    const text = container.textContent ?? '';
    for (const value of ['Changes', 'statusId', 'st-open', 'st-done', 'assignedTo', '—', 'u-7']) {
      expect(text).toContain(value);
    }
    // An unchanged field is left out.
    expect(text).not.toContain('title');
  });

  it('draws the grid table with the flag on: its columns, its saved settings and one row per changed field', () => {
    setTableGridFlag('on');
    const { container } = mount(<AuditChangesBlock eventRef={CHANGED} />);
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['field', 'before', 'after']);
    expect(settingsGear(container)).not.toBeNull();
    expect(gridColumnLines(container, 'field').map(([line]) => line)).toEqual(['statusId', 'assignedTo']);
    expect(gridColumnLines(container, 'before').map(([line]) => line)).toEqual(['st-open', '—']);
    expect(gridColumnLines(container, 'after').map(([line]) => line)).toEqual(['st-done', 'u-7']);
  });

  it('says why there are no changes instead of drawing an empty table', () => {
    setTableGridFlag('on');
    const { container } = mount(<AuditChangesBlock eventRef={event({ title: { before: 'A', after: 'A' } })} />);
    expect(gridRoot(container)).toBeNull();
    expect(container.textContent).not.toContain('Before');
  });

  it('draws the table loading while the event is read', () => {
    setTableGridFlag('on');
    const { container } = mount(<AuditChangesBlock eventRef={null} />);
    expect(gridRoot(container)).not.toBeNull();
    expect(container.textContent).not.toContain('statusId');
  });
});
