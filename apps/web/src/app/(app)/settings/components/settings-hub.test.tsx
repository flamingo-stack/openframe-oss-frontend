/**
 * The settings hub's "Log Out": an OSS tenant's only one on a desktop (no user cell in the
 * header, the burger menu is the phone's), so it stays there; the Mingo-first shell logs out
 * from its account menu, and its settings page has none. And the Billing card names no billing
 * where billing is hidden (the tier is `billing-visibility.ts`'s).
 *
 * Its first card (CU-17tkuw6h6ep): a SaaS tenant's is Device Guardrails, behind
 * `remote-access-approval`, in the place of "Guardrails & AI Settings", whose AI settings are
 * Mingo's own pages there; an OSS tenant keeps "Guardrails & AI Settings". The Branding card
 * (CU-17tkuw6c9qe) follows Download Apps once `branding-settings` is on.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { SettingsHub } from './settings-hub';

const mode = vi.hoisted(() => ({
  oss: true,
  remoteAccessApproval: 'off' as FeatureFlagGate,
  flags: {} as Record<string, 'on' | 'loading'>,
}));
const billing = vi.hoisted(() => ({ flag: 'off', access: 'denied', hidden: false }));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isOssTenantMode: () => mode.oss,
  isSaasTenantMode: () => !mode.oss,
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({
  useFeatureFlagGate: (name: string) => (name === 'billings' ? billing.flag : (mode.flags[name] ?? 'off')),
}));
vi.mock('@/app/hooks/use-billing-access-gate', () => ({ useBillingAccessGate: () => billing.access }));
vi.mock('@/lib/use-billing-visibility', () => ({ useIsBillingHidden: () => billing.hidden }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => mode.remoteAccessApproval,
}));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@/app/(auth)/auth/stores', () => ({
  useAuthStore: (selector: (state: { user: null; fetchFullProfile: () => void }) => unknown) =>
    selector({ user: null, fetchFullProfile: () => {} }),
}));
// The cards have tests of their own (and read the session); here, only the page's own controls.
vi.mock('./account-settings-card', () => ({ AccountSettingsCard: () => null }));
vi.mock('./biometric-login-card', () => ({ BiometricLoginCard: () => null }));
// A card: its title, and where it leads.
vi.mock('./setting-menu-item', () => ({
  SettingMenuItem: ({ href, title }: { href: string; title: string }) => <a href={href}>{title}</a>,
}));
// Relay modals (the `graphql` tag needs the compiler's transform), closed without a user.
vi.mock('./edit-profile-modal', () => ({ EditProfileModal: () => null }));
vi.mock('./email-verification-modal', () => ({ EmailVerificationModal: () => null }));
vi.mock('./email-verification-banner', () => ({ EmailVerificationBanner: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mode.flags = {};
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const logOutButton = () => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Log Out');

describe('SettingsHub Log Out', () => {
  it("is on an OSS tenant's settings page", () => {
    mode.oss = true;
    act(() => root.render(<SettingsHub />));
    expect(logOutButton()).toBeDefined();
  });

  it("is not on the Mingo-first shell's: its account menu logs out", () => {
    mode.oss = false;
    act(() => root.render(<SettingsHub />));
    expect(container.textContent).toContain('Settings');
    expect(logOutButton()).toBeUndefined();
  });
});

describe('SettingsHub Billing card', () => {
  afterEach(() => Object.assign(billing, { flag: 'off', access: 'denied', hidden: false }));

  it('is "Billing & Usage" where billing is shown', () => {
    Object.assign(billing, { flag: 'on', access: 'allowed' });
    act(() => root.render(<SettingsHub />));
    expect(container.textContent).toContain('Billing & Usage');
  });

  it('is "Usage" where billing is hidden', () => {
    Object.assign(billing, { flag: 'on', access: 'allowed', hidden: true });
    act(() => root.render(<SettingsHub />));
    expect(container.textContent).not.toContain('Billing & Usage');
    expect(container.textContent).toContain('Usage');
  });
});

const cards = () => [...container.querySelectorAll('a')].map(a => `${a.textContent} ${a.getAttribute('href')}`);

describe('SettingsHub first card', () => {
  it("on a SaaS tenant is Device Guardrails, in Guardrails & AI Settings' place", () => {
    Object.assign(mode, { oss: false, remoteAccessApproval: 'on' });
    act(() => root.render(<SettingsHub />));
    expect(cards()[0]).toBe('Device Guardrails /settings/device-guardrails');
    expect(cards().join()).not.toContain('Guardrails & AI Settings');
  });

  it('is drawn there while the flag is read, and leaves when it is off', () => {
    Object.assign(mode, { oss: false, remoteAccessApproval: 'loading' });
    act(() => root.render(<SettingsHub />));
    expect(cards()[0]).toBe('Device Guardrails /settings/device-guardrails');
    mode.remoteAccessApproval = 'off';
    act(() => root.render(<SettingsHub />));
    expect(cards().join()).not.toContain('Device Guardrails');
    expect(cards().join()).not.toContain('Guardrails & AI Settings');
    expect(cards()[0]).toBe('Employees /settings/employees');
  });

  it('on an OSS tenant is still Guardrails & AI Settings, whatever the flag', () => {
    for (const remoteAccessApproval of ['on', 'loading', 'off'] as const) {
      Object.assign(mode, { oss: true, remoteAccessApproval });
      act(() => root.render(<SettingsHub />));
      expect(cards()[0]).toBe('Guardrails & AI Settings /settings/ai-settings');
      expect(cards().join()).not.toContain('Device Guardrails');
    }
  });
});

describe('SettingsHub Branding card', () => {
  const titles = () => [...container.querySelectorAll('a')].map(card => card.textContent);

  it('follows Download Apps once its flag is on', () => {
    mode.flags = { 'branding-settings': 'on' };
    act(() => root.render(<SettingsHub />));
    expect(titles()[titles().indexOf('Download Apps') + 1]).toBe('Branding');
  });

  it('is not there while the flag is off or not answered yet', () => {
    act(() => root.render(<SettingsHub />));
    expect(titles()).toContain('Download Apps');
    expect(titles()).not.toContain('Branding');
    mode.flags = { 'branding-settings': 'loading' };
    act(() => root.render(<SettingsHub />));
    expect(titles()).not.toContain('Branding');
  });
});
