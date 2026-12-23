/** The "PSA Ticket" row of Ticket Details (CU-17tkuw6hgtc), as the core `InfoSection` draws it. */
import { InfoSection } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TicketExternalRef } from './ticket-external-ref-query';
import { ticketExternalRefRows } from './ticket-external-ref-row';

const PSA_URL = 'https://psa.example.com/tickets/48213';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function draw(externalRef: TicketExternalRef | null) {
  act(() => root.render(<InfoSection rows={ticketExternalRefRows(externalRef)} />));
}

describe('the PSA Ticket row', () => {
  it('with a link, opens the PSA ticket in a new tab from the system and the number, with an arrow', () => {
    draw({ system: 'halo', externalId: '48213', url: PSA_URL });
    const link = container.querySelector('a');
    expect(container.textContent).toBe('PSA Tickethalo #48213');
    expect(link?.textContent).toBe('halo #48213');
    expect(link?.getAttribute('href')).toBe(PSA_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.querySelectorAll('svg')).toHaveLength(1);
  });

  it('with only a number, says the same as plain text: nothing to open and no arrow', () => {
    draw({ system: 'halo', externalId: '48213', url: null });
    expect(container.textContent).toBe('PSA Tickethalo #48213');
    expect(container.querySelector('a, button, svg')).toBeNull();
  });

  it('is not there for a ticket without a reference', () => {
    expect(ticketExternalRefRows(null)).toEqual([]);
  });
});
