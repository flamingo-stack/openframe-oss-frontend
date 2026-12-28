/**
 * Where the Settings card's AI settings tabs live on a SaaS tenant (CU-17tkuw6h6eq): each old `?tab=` opens its page,
 * the edit form with it when the address asked for it, and a param it does not know rides along.
 */

import { describe, expect, it } from 'vitest';
import { aiSettingsNewPlace, aiSettingsRedirect } from './ai-settings-new-place';
import { routes } from './routes';

describe('aiSettingsNewPlace', () => {
  it("opens each tab's page: Mingo's and Fae's in Customization, Fae's guardrails in Mingo › Settings, the device ones in Settings", () => {
    expect(aiSettingsNewPlace('mingo')).toBe('/mingo/customization');
    expect(aiSettingsNewPlace('customer')).toBe('/mingo/customization?tab=fae');
    expect(aiSettingsNewPlace('guardrails')).toBe('/mingo/settings');
    expect(aiSettingsNewPlace('device-guardrails')).toBe('/settings/device-guardrails');
  });

  it("opens Mingo's for no tab, or for a tab the card never had, as the card's page opens its first", () => {
    expect(aiSettingsNewPlace(null)).toBe(routes.mingo.customization());
    expect(aiSettingsNewPlace(undefined)).toBe(routes.mingo.customization());
    expect(aiSettingsNewPlace('fae')).toBe(routes.mingo.customization());
    expect(aiSettingsNewPlace('')).toBe(routes.mingo.customization());
  });

  it('opens the edit form when asked, and writes nothing for it otherwise', () => {
    expect(aiSettingsNewPlace('mingo', { edit: true })).toBe('/mingo/customization?edit=true');
    expect(aiSettingsNewPlace('customer', { edit: true })).toBe('/mingo/customization?tab=fae&edit=true');
    expect(aiSettingsNewPlace('guardrails', { edit: true })).toBe('/mingo/settings?edit=true');
    expect(aiSettingsNewPlace('device-guardrails', { edit: true })).toBe('/settings/device-guardrails?edit=true');
    expect(aiSettingsNewPlace('guardrails', { edit: false })).toBe('/mingo/settings');
  });
});

describe('aiSettingsRedirect', () => {
  const redirect = (search: string) => aiSettingsRedirect(new URLSearchParams(search));

  it("sends an old address to its tab's page, edit mode kept", () => {
    expect(redirect('')).toBe('/mingo/customization');
    expect(redirect('tab=customer')).toBe('/mingo/customization?tab=fae');
    expect(redirect('tab=guardrails&edit=true')).toBe('/mingo/settings?edit=true');
    expect(redirect('edit=true&tab=device-guardrails')).toBe('/settings/device-guardrails?edit=true');
  });

  it('opens the view, not the form, for any other value of edit', () => {
    expect(redirect('tab=customer&edit=false')).toBe('/mingo/customization?tab=fae');
    expect(redirect('tab=guardrails&edit=')).toBe('/mingo/settings');
  });

  it('carries the params it does not know, as the /dashboard redirect does', () => {
    expect(redirect('tab=customer&edit=true&utm_source=mail')).toBe(
      '/mingo/customization?tab=fae&edit=true&utm_source=mail',
    );
    expect(redirect('utm_source=mail&tab=mingo')).toBe('/mingo/customization?utm_source=mail');
  });
});
