/**
 * A setting's switch takes a requirement (RBAC, CU-17tkuw6b73x): unmet, the switch is disabled and the reason is read
 * from the box around it; met or none, it switches as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchCard } from './switch-card';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render(met: boolean | undefined, onCheckedChange: (checked: boolean) => void) {
  act(() =>
    root.render(
      <SwitchCard
        label="Auto-update all devices"
        checked={false}
        onCheckedChange={onCheckedChange}
        requires={met === undefined ? undefined : { met, reason: 'Needs Manage on Software' }}
      />,
    ),
  );
  return container.querySelector('[role="switch"]') as HTMLButtonElement;
}

describe('SwitchCard', () => {
  it.each([undefined, true])('switches when its requirement is %s', met => {
    const onCheckedChange = vi.fn();
    const toggle = render(met, onCheckedChange);
    act(() => toggle.click());
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('disables the switch with the reason when its requirement is unmet', () => {
    const onCheckedChange = vi.fn();
    const toggle = render(false, onCheckedChange);
    expect(toggle.disabled).toBe(true);
    act(() => toggle.click());
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(toggle.closest('span[tabindex="0"]')).not.toBeNull();
  });
});
