// What the Install / Update Software form draws before the flags answer (CU-17tkuw6g5tv): the form is on the page from
// its first frame, so Update Settings keep their place on SaaS, nothing submits, and their defaults (which the form takes
// once, as it mounts) are the ones the answer gives.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoftwareActionView } from './software-action-view';

interface Env {
  saas: boolean;
  gates: Record<string, 'loading' | 'on' | 'off'>;
  form: Record<string, unknown> | null;
  /** What every form took as its defaults, as it mounted. */
  mountedWith: unknown[];
}
const env = vi.hoisted((): Env => ({ saas: true, gates: {}, form: null, mountedWith: [] }));

vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async () => {
  const { useState } = await import('react');
  return {
    DEVICE_STATUS: { MANAGED: 'MANAGED' },
    PAST_START_MESSAGE: '',
    SCHEDULE_TIME_REFERENCE_OPTIONS: [],
    earliestScheduleDay: () => new Date(0),
    getTimeSlotOptions: () => [],
    isScheduleStartInPast: () => false,
    ErrorBoundary: () => null,
    PackageSearchFieldPlaceholder: () => null,
    SoftwareActionForm: (props: Record<string, unknown>) => {
      env.form = props;
      useState(() => env.mountedWith.push(props.updateUserNotifications));
      return null;
    },
  };
});
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: (name: string) => env.gates[name] ?? 'off' }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => env.saas,
}));
vi.mock('./bundle-device-picker', () => ({ BundleDevicePicker: () => null }));
vi.mock('./package-search-field', () => ({ PackageSearchField: () => null }));
vi.mock('./use-draft-bundle', () => ({
  useDraftBundle: () => ({
    bundleId: 'b-1',
    deviceCount: 2,
    createError: null,
    retryCreate: () => {},
    markSubmitted: () => {},
  }),
}));
vi.mock('./use-software-action-submit', () => ({
  useSoftwareActionSubmit: () => ({ submit: () => {}, isSubmitting: false }),
}));

let root: Root;
const render = () => act(() => root.render(<SoftwareActionView action="UPDATE" />));

beforeEach(() => {
  env.saas = true;
  env.gates = { 'software-update-settings': 'loading', 'software-update-notifications': 'loading' };
  env.form = null;
  env.mountedWith = [];
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('SoftwareActionView before the flags answer', () => {
  it('keeps the place of Update Settings on SaaS, and does not submit', () => {
    render();
    expect(env.form).toMatchObject({ showUpdateSettings: true, submitDisabled: true });

    env.gates = { 'software-update-settings': 'on', 'software-update-notifications': 'off' };
    render();
    expect(env.form).toMatchObject({ showUpdateSettings: true, submitDisabled: false });
    // The same form: nothing typed before the answer is lost.
    expect(env.mountedWith).toEqual([false]);
  });

  it('draws none on a self-hosted tenant, which has no such flag', () => {
    env.saas = false;
    render();
    expect(env.form).toMatchObject({ showUpdateSettings: false });
  });

  it('opens them on the defaults of a tenant whose devices can notify, once the flag says so', () => {
    render();
    env.gates = { 'software-update-settings': 'on', 'software-update-notifications': 'on' };
    render();
    expect(env.mountedWith).toEqual([false, true]);
  });
});
