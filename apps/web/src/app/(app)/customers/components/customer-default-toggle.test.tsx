/**
 * The "Use the default …" row of a customer's AI blocks (RBAC, CU-17tkuw6b73x): the default lives in Settings, so
 * without Settings Manage the box and "Edit Default …" are drawn disabled with the reason; with it, as before.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { CustomerDefaultToggle } from './customer-default-toggle';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

afterEach(() => {
  unmountAll();
  router.push.mockClear();
});

function render(requires?: { met: boolean; reason: string }) {
  const onCheckedChange = vi.fn();
  const { container } = mount(
    <CustomerDefaultToggle
      id="use-default-guardrails"
      label="Use the default AI-Assistant guardrails"
      description="Inherits all guardrail settings from your global configuration."
      checked
      onCheckedChange={onCheckedChange}
      editLabel="Edit Default Guardrails"
      editHref="/settings/ai-settings?tab=guardrails&edit=true"
      requires={requires}
    />,
  );
  const box = container.querySelector<HTMLButtonElement>('button[role="checkbox"]');
  const edit = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Edit Default Guardrails');
  if (!box || !edit) throw new Error('row not drawn');
  return { container, box, edit, onCheckedChange };
}

describe('CustomerDefaultToggle', () => {
  it('without Settings Manage: the box and Edit Default are disabled, the reason on the row', () => {
    const { container, box, edit, onCheckedChange } = render({ met: false, reason: 'Needs Manage on Settings' });
    expect(box.disabled).toBe(true);
    expect(edit.disabled).toBe(true);
    // The disabled controls take no pointer: the reason is read from the focusable box around the row.
    expect(container.firstElementChild?.getAttribute('tabindex')).toBe('0');
    box.click();
    edit.click();
    expect(onCheckedChange).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('with it: toggles, and Edit Default opens the default in Settings', () => {
    const { container, box, edit, onCheckedChange } = render({ met: true, reason: 'Needs Manage on Settings' });
    expect(container.querySelector('[tabindex="0"]')).toBeNull();
    box.click();
    expect(onCheckedChange).toHaveBeenCalledWith(false);
    edit.click();
    expect(router.push).toHaveBeenCalledWith('/settings/ai-settings?tab=guardrails&edit=true');
  });
});
