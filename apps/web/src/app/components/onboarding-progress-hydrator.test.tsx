// Pins when the onboarding progress is asked for: once on mount, once more after a failure, again on the next mount
// (the shell's, once a subscription lock that refused it is gone), and never while it is known.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { OnboardingProgressHydrator } from './onboarding-progress-hydrator';

const { refresh, environment } = vi.hoisted(() => ({ refresh: vi.fn(), environment: {} }));

vi.mock('react-relay', () => ({ useRelayEnvironment: () => environment }));
vi.mock('@/graphql/onboarding/onboarding-progress-relay', () => ({ refreshOnboardingProgress: refresh }));

const progress = { completedSteps: [], completed: false, completedAt: null };
let root: Root;

function mount() {
  root = createRoot(document.createElement('div'));
  act(() => root.render(<OnboardingProgressHydrator />));
}

beforeEach(() => {
  refresh.mockReset();
  useOnboardingStore.getState().reset();
  mount();
});

afterEach(() => {
  act(() => root.unmount());
});

it('asks once while the answer is out, and not again once it is in', () => {
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() => useOnboardingStore.getState().setTenant(progress));
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('asks once more after a failure, then waits for the next mount', () => {
  act(() => useOnboardingStore.getState().setLoaded());
  expect(refresh).toHaveBeenCalledTimes(2);
  act(() => useOnboardingStore.getState().setLoaded());
  expect(refresh).toHaveBeenCalledTimes(2);
  act(() => root.unmount());
  mount();
  expect(refresh).toHaveBeenCalledTimes(3);
});

it('asks again when the store is emptied', () => {
  act(() => useOnboardingStore.getState().setTenant(progress));
  act(() => useOnboardingStore.getState().reset());
  expect(refresh).toHaveBeenCalledTimes(2);
});
