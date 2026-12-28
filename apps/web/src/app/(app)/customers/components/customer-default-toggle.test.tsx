/**
 * The "Use the default …" row of a customer's AI blocks (RBAC, CU-17tkuw6b73x): the default lives in Settings, so
 * without Settings Manage the box and "Edit Default …" are drawn disabled with the reason; with it, as before. Every
 * customer shares the default, so a person limited to some of them (CU-17tkuw6b742) may use it but not edit it.
 */
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { CustomerDefaultToggle } from './customer-default-toggle';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);

beforeEach(() => {
  person.me = everythingBut();
  answerFeatureFlags({ roles: true, 'roles-customer-scope': true });
});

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
    person.me = everythingBut('SETTINGS_MANAGE');
    const { container, box, edit, onCheckedChange } = render({ met: false, reason: 'Needs Manage on Settings' });
    expect(box.disabled).toBe(true);
    expect(edit.disabled).toBe(true);
    // The disabled controls take no pointer: the reason is read from the focusable box around the row.
    expect([...container.querySelectorAll('[tabindex="0"]')]).toEqual([container.firstElementChild]);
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
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
  });

  it('limited to some customers: the box is theirs, Edit Default is disabled with the reason', () => {
    person.me = limitedTo('own');
    const { box, edit, onCheckedChange } = render({ met: true, reason: '' });
    expect(edit.disabled).toBe(true);
    const reason = edit.closest<HTMLElement>('span[tabindex="0"]');
    act(() => reason?.focus());
    expect(document.getElementById(reason?.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Needs access to every customer',
    );

    // The row is a label: a click on the disabled button lands on the box around it, and must not toggle the row.
    // jsdom takes a focusable box for a control and never passes its click on to the label, so what is checked is that
    // the click is cancelled.
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => void reason?.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
    expect(router.push).not.toHaveBeenCalled();
    act(() => box.click());
    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('limited, with the customer scope off: as before', () => {
    person.me = limitedTo('own');
    answerFeatureFlags({ roles: true, 'roles-customer-scope': false });
    expect(render({ met: true, reason: '' }).edit.disabled).toBe(false);
  });
});
