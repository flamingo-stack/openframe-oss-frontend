/**
 * Discard and Create Ticket of a held email (RBAC): both are ticket changes (`discardHeldEmail`, `releaseHeldEmail`),
 * so without Tickets Manage they are drawn disabled with the reason, in both layouts; with it they act as before.
 */
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { HeldEmailReason } from '@/generated/schema-enums';
import { heldEmailColumns } from './held-email-columns';
import type { HeldEmailRow } from './held-email-row';

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));

const ROW: HeldEmailRow = {
  id: 'held-1',
  subject: 'Printer',
  reason: HeldEmailReason.UNKNOWN_SENDER,
  canRelease: true,
};
const UNMET = { met: false, reason: 'Needs Manage on Tickets' };

afterEach(unmountAll);

/** Renders the action cells `heldEmailColumns` builds for `layout`; their buttons, by name, with the handlers. */
function actionButtons(layout: 'cards' | 'grid', requires?: { met: boolean; reason: string }) {
  const handlers = { onDiscard: vi.fn(), onRelease: vi.fn() };
  const columns = heldEmailColumns({ layout, withMailbox: false, ...handlers, requires });
  const actionIds = layout === 'grid' ? ['discard', 'release'] : ['actions'];
  const cells = columns
    .filter(column => actionIds.includes(column.id ?? ''))
    .map(column =>
      (column.cell as (props: { row: { original: HeldEmailRow } }) => ReactElement)({ row: { original: ROW } }),
    );
  const { container } = mount(<>{cells}</>);
  const button = (name: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  return { container, handlers, discard: button('Discard email'), release: button('Create ticket') };
}

describe('heldEmailColumns: Discard and Create Ticket', () => {
  it.each(['cards', 'grid'] as const)('act with Tickets Manage (%s)', layout => {
    const { discard, release, handlers, container } = actionButtons(layout, { met: true, reason: UNMET.reason });
    discard?.click();
    release?.click();
    expect(handlers.onDiscard).toHaveBeenCalledWith(ROW);
    expect(handlers.onRelease).toHaveBeenCalledWith(ROW);
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it.each(['cards', 'grid'] as const)('without it: both disabled, each in a box carrying the reason (%s)', layout => {
    const { discard, release, handlers, container } = actionButtons(layout, UNMET);
    expect(discard?.disabled).toBe(true);
    expect(release?.disabled).toBe(true);
    discard?.click();
    release?.click();
    expect(handlers.onDiscard).not.toHaveBeenCalled();
    expect(handlers.onRelease).not.toHaveBeenCalled();
    expect(container.querySelectorAll('span[tabindex="0"]')).toHaveLength(2);
  });
});
