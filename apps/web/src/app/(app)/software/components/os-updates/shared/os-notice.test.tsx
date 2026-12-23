/**
 * An OS notice's buttons take a requirement (RBAC, CU-17tkuw6b73x): unmet, the button is disabled and the reason is
 * read from the box around it; met or none, the button works as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OsNotice } from './os-notice';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render(met: boolean | undefined, onClick: () => void) {
  act(() =>
    root.render(
      <OsNotice
        tone="info"
        title="Skipped 2 days ago"
        description="OpenFrame won't install it."
        actions={[
          {
            label: 'Allow This Update',
            onClick,
            requires: met === undefined ? undefined : { met, reason: 'Needs Manage on Software' },
          },
        ]}
      />,
    ),
  );
  return container.querySelector('button') as HTMLButtonElement;
}

describe('OsNotice actions', () => {
  it.each([undefined, true])('runs the action when its requirement is %s', met => {
    const onClick = vi.fn();
    const button = render(met, onClick);
    act(() => button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('disables the action with the reason when its requirement is unmet', () => {
    const onClick = vi.fn();
    const button = render(false, onClick);
    expect(button.disabled).toBe(true);
    act(() => button.click());
    expect(onClick).not.toHaveBeenCalled();
    expect(button.closest('span[tabindex="0"]')).not.toBeNull();
  });
});
