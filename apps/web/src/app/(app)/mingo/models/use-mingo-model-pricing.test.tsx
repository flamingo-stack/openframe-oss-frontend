import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useMingoModelPricing } from './use-mingo-model-pricing';

const billing = vi.hoisted(() => ({ hidden: false, view: 'allowed', asked: vi.fn() }));

vi.mock('react-relay', () => ({ graphql: () => ({}) }));
vi.mock('@/lib/billing-visibility', () => ({ isBillingHidden: () => billing.hidden }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (permission === 'BILLING_VIEW' ? billing.view : 'denied'),
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: (_query: unknown, _variables: unknown, enabled: boolean) => {
    billing.asked(enabled);
    return {
      data: {
        aiModelRates: [
          { providerType: 'ANTHROPIC', modelName: 'example', inputTokenRate: 1.333, outputTokenRate: 6.667 },
          { providerType: 'OPENAI', modelName: 'example', inputTokenRate: 0.3, outputTokenRate: 1.5 },
        ],
      },
    };
  },
}));

it('quotes model rates by provider and exact model ID', () => {
  const root = createRoot(document.createElement('div'));
  const observed = vi.fn();

  function Probe() {
    const pricing = useMingoModelPricing(true);
    useEffect(() => {
      observed(pricing.rateFor('OPENAI', 'example'), pricing.rateFor('OPENAI', 'missing'));
    }, [pricing]);
    return null;
  }

  try {
    act(() => root.render(<Probe />));
    expect(observed).toHaveBeenCalledWith({ input: 0.3, output: 1.5 }, undefined);
  } finally {
    act(() => root.unmount());
  }
});

it('reads nothing and quotes nothing in the mobile shell', () => {
  billing.hidden = true;
  const root = createRoot(document.createElement('div'));
  const observed = vi.fn();

  function Probe() {
    const pricing = useMingoModelPricing(true);
    useEffect(() => {
      observed(pricing.shown, pricing.rateFor('OPENAI', 'example'));
    }, [pricing]);
    return null;
  }

  try {
    act(() => root.render(<Probe />));
    expect(observed).toHaveBeenCalledWith(false, undefined);
  } finally {
    act(() => root.unmount());
    billing.hidden = false;
  }
});

// RBAC (CU-17tkuw6b73x): the rates are Billing's, and the backend refuses them without View on it.
it.each(['denied', 'loading'])('reads nothing and quotes nothing while View on Billing is %s', view => {
  billing.view = view;
  billing.asked.mockClear();
  const root = createRoot(document.createElement('div'));
  const observed = vi.fn();

  function Probe() {
    const pricing = useMingoModelPricing(true);
    useEffect(() => {
      observed(pricing.shown, pricing.rateFor('OPENAI', 'example'));
    }, [pricing]);
    return null;
  }

  try {
    act(() => root.render(<Probe />));
    expect(observed).toHaveBeenCalledWith(false, undefined);
    expect(billing.asked).toHaveBeenCalledWith(false);
    expect(billing.asked).not.toHaveBeenCalledWith(true);
  } finally {
    act(() => root.unmount());
    billing.view = 'allowed';
  }
});
