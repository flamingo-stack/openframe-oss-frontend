/**
 * The page-header button that collapses to its icon on a narrow content area: with an unmet requirement (RBAC) both of
 * its buttons are disabled and the reason is read from a box that shows at the same widths as the button, so no empty,
 * focusable box is left at the other width.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from './live-table.fixtures';
import { ResponsiveActionButton } from './responsive-action-button';

afterEach(unmountAll);

const buttons = (container: HTMLElement) => Array.from(container.querySelectorAll('button'));

describe('ResponsiveActionButton', () => {
  it('acts on both buttons when nothing is required', () => {
    const onClick = vi.fn();
    const { container } = mount(<ResponsiveActionButton label="Run Script" icon={<span />} onClick={onClick} />);
    expect(buttons(container)).toHaveLength(2);
    for (const button of buttons(container)) button.click();
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(container.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('disables both buttons when the requirement is unmet, each in a box with its own widths', () => {
    const onClick = vi.fn();
    const { container } = mount(
      <ResponsiveActionButton
        label="Run Script"
        icon={<span />}
        onClick={onClick}
        requires={{ met: false, reason: 'Needs Manage on Script runs' }}
      />,
    );
    for (const button of buttons(container)) {
      expect(button.disabled).toBe(true);
      button.click();
    }
    expect(onClick).not.toHaveBeenCalled();
    const boxes = Array.from(container.querySelectorAll('span[tabindex="0"]'));
    expect(boxes.map(box => box.className)).toEqual([
      expect.stringContaining('hidden content-md:inline-flex'),
      expect.stringContaining('content-md:hidden'),
    ]);
  });
});
