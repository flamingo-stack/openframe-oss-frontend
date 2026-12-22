/**
 * The settings hub's "Log Out": an OSS tenant's only one on a desktop (no user cell in the
 * header, the burger menu is the phone's), so it stays there; the Mingo-first shell logs out
 * from its account menu, and its settings page has none.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsHub } from './settings-hub';

const mode = vi.hoisted(() => ({ oss: true }));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isOssTenantMode: () => mode.oss,
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => 'off' }));
vi.mock('@/app/hooks/use-billing-access-gate', () => ({ useBillingAccessGate: () => 'denied' }));
// RBAC (CU-17tkuw6b73x): roles off unless a test says otherwise, so every card is open, as before.
const access = vi.hoisted(() => ({ held: 'all' as 'loading' | 'all' | ReadonlySet<string> }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useHeldPermissions: () => access.held }));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@/app/(auth)/auth/stores', () => ({
  useAuthStore: (selector: (state: { user: null; fetchFullProfile: () => void }) => unknown) =>
    selector({ user: null, fetchFullProfile: () => {} }),
}));
// The cards have tests of their own (and read the session); here, only the page's own controls.
vi.mock('./account-settings-card', () => ({ AccountSettingsCard: () => null }));
vi.mock('./biometric-login-card', () => ({ BiometricLoginCard: () => null }));
vi.mock('./setting-menu-item', () => ({ SettingMenuItem: ({ title }: { title: string }) => <p data-card>{title}</p> }));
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
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  access.held = 'all';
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

/**
 * RBAC (CU-17tkuw6b73x): with roles on, a card for an area the person has no View on leaves the grid; with roles off
 * every card stays. Download Apps needs nothing.
 */
describe('SettingsHub cards by permission', () => {
  const cards = () => [...container.querySelectorAll('[data-card]')].map(card => card.textContent);

  it('keeps every card with roles off', () => {
    mode.oss = true;
    act(() => root.render(<SettingsHub />));
    expect(cards()).toEqual(
      expect.arrayContaining(['Employees', 'API Keys Management', 'SSO Configuration', 'Troubleshooting']),
    );
  });

  it('shows only the cards whose View the person holds', () => {
    mode.oss = true;
    access.held = new Set(['API_KEYS_VIEW', 'DEVICES_VIEW']);
    act(() => root.render(<SettingsHub />));
    expect(cards()).toEqual(['API Keys Management', 'Download Apps', 'Troubleshooting']);
  });

  it("names each card's permission", () => {
    mode.oss = true;
    const shownWith = (permission: string) => {
      access.held = new Set([permission]);
      act(() => root.render(<SettingsHub key={permission} />));
      return cards().filter(title => title !== 'Download Apps');
    };
    expect(shownWith('SETTINGS_VIEW')).toEqual([
      'Guardrails & AI Settings',
      'Architecture Overview',
      'SSO Configuration',
    ]);
    expect(shownWith('USERS_AND_ROLES_VIEW')).toEqual(['Employees']);
  });
});
