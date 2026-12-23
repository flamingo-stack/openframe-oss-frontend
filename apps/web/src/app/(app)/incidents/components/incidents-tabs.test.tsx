/** Archive Resolved carries Manage on Incidents (RBAC, CU-17tkuw6b73x): the header draws it disabled with the reason. */
import { describe, expect, it, vi } from 'vitest';
import { archiveResolvedAction } from './incidents-tabs';

describe('archiveResolvedAction', () => {
  it.each([
    { met: true, reason: 'Needs Manage on Incidents' },
    { met: false, reason: 'Needs Manage on Incidents' },
  ])('hands the header its requirement (met: $met)', requires => {
    const onClick = vi.fn();
    const action = archiveResolvedAction(onClick, requires);
    expect(action).toMatchObject({ label: 'Archive Resolved', onClick, requires });
  });
});
