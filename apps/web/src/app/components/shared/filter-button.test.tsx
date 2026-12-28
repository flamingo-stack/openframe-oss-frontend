/** The button that opens a list's filter modal: the number of applied filter groups, on it and in its name. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilterButton } from './filter-button';

describe('FilterButton', () => {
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

  const render = (activeCount: number, onClick = vi.fn(), disabled = false) => {
    act(() => root.render(<FilterButton activeCount={activeCount} onClick={onClick} disabled={disabled} />));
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

  it('does not open the modal while it is locked', () => {
    const onClick = render(1, vi.fn(), true);
    act(() => button()?.click());
    expect(onClick).not.toHaveBeenCalled();
  });
});
