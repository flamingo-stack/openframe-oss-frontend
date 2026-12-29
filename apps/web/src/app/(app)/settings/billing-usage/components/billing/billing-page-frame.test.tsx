import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => undefined }));

/** What the signed-in person's role lacks. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);

import { BillingPageFrame, READ_ONLY_BILLING_ACTIONS } from './billing-page-frame';

beforeEach(stubLayoutApis);
afterEach(() => {
  unmountAll();
  denied.clear();
});

describe('the billing header', () => {
  it('holds the typical actions, which do nothing, until the subscription answers', () => {
    const { container } = mount(<BillingPageFrame loadingActions>body</BillingPageFrame>);

    expect(container.textContent).toContain('Manage AI Balance');
    const actions = [...container.querySelectorAll('button')].filter(
      button => button.textContent !== 'Back to Settings',
    );
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action.disabled || action.closest('[inert]') !== null, action.outerHTML).toBe(true);
    }
  });

  it('draws the typical action disabled as soon as the role is known to lack Billing Manage', () => {
    const typical = () =>
      [...mount(<BillingPageFrame loadingActions>body</BillingPageFrame>).container.querySelectorAll('button')].filter(
        button => button.textContent === 'Manage AI Balance',
      );
    expect(typical().map(button => button.disabled)).not.toContain(true);
    denied.add('BILLING_MANAGE');
    expect(typical().map(button => button.disabled)).not.toContain(false);
    expect(typical()).not.toHaveLength(0);
  });

  it('draws what the page gives it once it has answered, with no action of its own', () => {
    const { container } = mount(<BillingPageFrame actions={[]}>body</BillingPageFrame>);
    expect(container.textContent).not.toContain('Manage AI Balance');
  });

  it('never offers a change in the read-only build', () => {
    const { container } = mount(<BillingPageFrame actions={READ_ONLY_BILLING_ACTIONS}>body</BillingPageFrame>);
    expect(container.textContent).toContain('Manage Billing');
    expect(container.textContent).not.toContain('Manage AI Balance');
  });
});
