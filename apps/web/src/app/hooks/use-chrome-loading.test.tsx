/**
 * RBAC (CU-17tkuw6b73x): the shell keeps its placeholder until `/me` and the roles flag say which entries the person
 * has, so an entry they cannot open never shows for a moment. It waits as it did for the flags and the onboarding
 * progress, and no wait lasts forever.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChromeLoading } from './use-chrome-loading';
import { FAIL_OPEN_AFTER_MS } from './use-fail-open';

const answers = vi.hoisted(() => ({ flags: true, held: 'all' as 'loading' | 'all' | ReadonlySet<string> }));
vi.mock('./use-feature-flag', () => ({ useFeatureFlagsReady: () => answers.flags, useFeatureFlag: () => false }));
vi.mock('./use-permission-gate', () => ({
  useHeldPermissions: () => answers.held,
  useAdminRoleGate: () => 'allowed',
}));

let root: Root;
let container: HTMLDivElement;

function Shell({ waiting }: { waiting: boolean }) {
  return <>{useChromeLoading(waiting) ? 'placeholder' : 'entries'}</>;
}

function drawn(waiting = false) {
  act(() => root.render(<Shell waiting={waiting} />));
  return container.textContent;
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(answers, { flags: true, held: 'all' });
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useChromeLoading', () => {
  it('waits for the permissions, then draws the entries', () => {
    answers.held = 'loading';
    expect(drawn()).toBe('placeholder');
    answers.held = new Set(['DEVICES_VIEW']);
    expect(drawn()).toBe('entries');
  });

  it('waits for the flags, and for what the shell itself waits on', () => {
    answers.flags = false;
    expect(drawn()).toBe('placeholder');
    answers.flags = true;
    expect(drawn(true)).toBe('placeholder');
    expect(drawn()).toBe('entries');
  });

  it('stops waiting when an answer never comes', () => {
    answers.held = 'loading';
    expect(drawn()).toBe('placeholder');
    act(() => vi.advanceTimersByTime(FAIL_OPEN_AFTER_MS));
    expect(container.textContent).toBe('entries');
  });
});
