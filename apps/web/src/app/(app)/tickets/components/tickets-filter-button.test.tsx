/**
 * The filter button counts the filter groups applied in the Filter Tickets modal, so a filtered board or table
 * does not look like the full one. Search and tags are drawn beside the button and are not counted.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countModalFilters, TicketsFilterButton } from './tickets-filter-button';

describe('countModalFilters', () => {
  it('counts nothing when no filter is applied', () => {
    expect(countModalFilters({})).toBe(0);
    expect(
      countModalFilters({ organizationIds: [], assigneeIds: [], unreadOnly: false, activity: [], status: [] }),
    ).toBe(0);
  });

  it.each([
    ['customer', { organizationIds: ['o-1'] }],
    ['assignee', { assigneeIds: ['u-1'] }],
    ['new messages only', { unreadOnly: true }],
    ['activity', { activity: ['STALE'] }],
    ['status', { status: ['s-1'] }],
  ])('counts the %s filter as one group', (_, filters) => {
    expect(countModalFilters(filters)).toBe(1);
  });

  it('counts groups, not the values in them', () => {
    expect(
      countModalFilters({
        organizationIds: ['o-1', 'o-2'],
        assigneeIds: ['u-1', 'u-2', 'u-3'],
        unreadOnly: true,
        activity: ['ACTIVE', 'STALE'],
        status: ['s-1', 's-2'],
      }),
    ).toBe(5);
  });
});

describe('TicketsFilterButton', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (activeCount: number, onClick = vi.fn()) => {
    act(() => root.render(<TicketsFilterButton activeCount={activeCount} onClick={onClick} />));
    return onClick;
  };
  const button = () => container.querySelector('button');

  it('shows no badge and a plain label when nothing is applied', () => {
    render(0);
    expect(button()?.getAttribute('aria-label')).toBe('Open filters');
    expect(container.textContent).toBe('');
  });

  it('shows the count and says it in the label when filters are applied', () => {
    render(2);
    expect(button()?.getAttribute('aria-label')).toBe('Open filters (2 applied)');
    expect(container.textContent).toBe('2');
  });

  it('opens the modal on click', () => {
    const onClick = render(1);
    act(() => button()?.click());
    expect(onClick).toHaveBeenCalledOnce();
  });
});
