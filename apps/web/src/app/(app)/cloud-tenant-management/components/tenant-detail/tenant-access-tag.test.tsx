import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DirectoryAccessState } from '@/generated/schema-enums';
import { accessStateHint } from '../../utils/tenant-presentation';
import { TenantAccessTag } from './tenant-access-tag';

let container: HTMLDivElement;
let root: Root;

function render(state: string) {
  act(() => root.render(<TenantAccessTag state={state} />));
}

describe('TenantAccessTag', () => {
  beforeEach(() => {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('explains a pending tenant on hover and to a screen reader', () => {
    const hint = accessStateHint(DirectoryAccessState.PENDING);
    render(DirectoryAccessState.PENDING);
    expect(container.textContent).toContain('Pending');
    expect(container.querySelector('.sr-only')?.textContent).toBe(hint);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    act(() => {
      container.firstElementChild?.dispatchEvent(new MouseEvent('mouseenter'));
    });
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain(hint);
  });

  it('adds no explanation to a readable tenant', () => {
    render(DirectoryAccessState.READ_ONLY);
    expect(container.textContent).toBe('Read only');
  });
});
