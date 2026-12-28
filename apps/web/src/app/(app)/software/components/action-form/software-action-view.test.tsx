// What the Install / Update Software form draws before the flags answer (CU-17tkuw6g5tv): the form is on the page from
// its first frame, so Update Settings keep their place on SaaS, nothing submits, and the answer reaches the form the user
// may already be filling in.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoftwareActionView } from './software-action-view';

interface Env {
  saas: boolean;
  gates: Record<string, 'loading' | 'on' | 'off'>;
  form: Record<string, unknown> | null;
  /** How many times the form was mounted: a second mount drops what was filled in. */
  mounts: number;
}
const env = vi.hoisted((): Env => ({ saas: true, gates: {}, form: null, mounts: 0 }));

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
      useState(() => (env.mounts += 1));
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
  env.mounts = 0;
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
    expect(env.mounts).toBe(1);
  });

  it('draws none on a self-hosted tenant, which has no such flag', () => {
    env.saas = false;
    render();
    expect(env.form).toMatchObject({ showUpdateSettings: false });
  });

  it('gives the same form the defaults of a tenant whose devices can notify, once the flag says so', () => {
    render();
    expect(env.form).toMatchObject({ updateUserNotifications: false });

    env.gates = { 'software-update-settings': 'on', 'software-update-notifications': 'on' };
    render();
    expect(env.form).toMatchObject({ updateUserNotifications: true });
    expect(env.mounts).toBe(1);
  });
});
