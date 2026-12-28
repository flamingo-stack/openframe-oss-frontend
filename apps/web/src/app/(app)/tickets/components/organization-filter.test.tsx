/**
 * The customers picker locks with the form around it: the OS update policy form disables every field while it loads,
 * saves or deletes, and a pick made meanwhile was dropped by the values that arrived or left out of the request.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrganizationFilter } from './organization-filter';

vi.mock('../hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [{ value: 'org-1', label: 'Acme' }], isLoading: false }),
}));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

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

const input = () => container.querySelector('input');

describe('OrganizationFilter', () => {
  it('takes picks by default', () => {
    act(() => root.render(<OrganizationFilter value={[]} onChange={() => {}} />));
    expect(input()?.disabled).toBe(false);
  });

  it('locks its field when disabled', () => {
    act(() => root.render(<OrganizationFilter value={['org-1']} onChange={() => {}} disabled />));
    expect(input()?.disabled).toBe(true);
  });
});
