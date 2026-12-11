/**
 * The STATUS funnel of both Tickets on Hold layouts holds one reason: the API filters by one, and a funnel that takes
 * several would drop all but one of them on Apply.
 */
import { describe, expect, it, vi } from 'vitest';
import { HELD_REASON_FILTER_OPTIONS } from '../../utils/held-email-presentation';
import { HELD_EMAIL_COLUMNS, heldEmailColumns } from './held-email-columns';

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));

describe('heldEmailColumns STATUS', () => {
  it.each(['cards', 'grid'] as const)('offers every reason in a funnel of one pick (%s)', layout => {
    const columns = heldEmailColumns({ layout, withMailbox: true, onDiscard: vi.fn(), onRelease: vi.fn() });
    const status = columns.find(column => column.id === HELD_EMAIL_COLUMNS.status.id);
    expect(status?.meta?.filter).toEqual({ options: HELD_REASON_FILTER_OPTIONS, single: true });
  });
});
