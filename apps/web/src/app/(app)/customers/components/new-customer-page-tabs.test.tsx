/**
 * Edit Customer's Customer Device Guardrails tab opens with either of its flags (`remote-access-approval`,
 * `windows-mdm`), and is gone when neither is on. While the flags are read it is kept, its panel in a loading scope.
 */

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/customers/edit',
  useSearchParams: () => new URLSearchParams('id=org-1&tab=device-guardrails'),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('../hooks/use-customer-form', () => ({
  useCustomerForm: () => ({ form: {}, isEditMode: true, customerLoaded: true, refs: {} }),
}));
vi.mock('../hooks/use-customer-logo', () => ({ useCustomerLogo: () => ({}) }));
vi.mock('./customer-form-fields', () => ({ CustomerFormFields: () => null }));
vi.mock('./customer-ai-configuration/customer-ai-configuration', () => ({ CustomerAiConfiguration: () => null }));
vi.mock('./customer-guardrails-settings', () => ({ CustomerGuardrailsSettings: () => null }));
vi.mock('./customer-device-guardrails-settings', () => ({
  CustomerDeviceGuardrailsSettings: function Panel() {
    return <output>{useLoadingScope() ? 'loading' : 'live'}</output>;
  },
}));

import { NewCustomerPage } from './new-customer-page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  useFeatureFlagsStore.getState().reset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<NewCustomerPage organizationId="org-1" />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.__ENV = { NODE_ENV: 'test' };
});

const panel = () => container.querySelector('output');

describe("Edit Customer's Customer Device Guardrails tab", () => {
  it.each([
    { 'remote-access-approval': true },
    { 'windows-mdm': true },
    { 'remote-access-approval': true, 'windows-mdm': true },
  ])('opens with %j', flags => {
    expect(panel()?.textContent).toBe('loading');
    act(() => answerFeatureFlags(flags));
    expect(panel()?.textContent).toBe('live');
    expect(panel()?.closest('.hidden')).toBeNull();
    expect(container.textContent).toContain('Customer Device Guardrails');
  });

  it('is gone when neither flag is on', () => {
    act(() => answerFeatureFlags({ 'tenant-management': true }));
    expect(panel()).toBeNull();
    expect(container.textContent).not.toContain('Customer Device Guardrails');
  });
});
