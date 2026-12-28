/**
 * A link to an AI settings tab (CU-17tkuw6h6eq): on a SaaS tenant straight to the tab's own page, on an OSS tenant the
 * Settings card's page, as before.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiSettingsTab } from './routes';

const mode = vi.hoisted(() => ({ saas: true }));
vi.mock('./app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => mode.saas,
}));

import { aiSettingsHref } from './ai-settings-href';

const EDIT_LINKS: ReadonlyArray<[AiSettingsTab, string, string]> = [
  ['mingo', '/mingo/customization?edit=true', '/settings/ai-settings?tab=mingo&edit=true'],
  ['customer', '/mingo/customization?tab=fae&edit=true', '/settings/ai-settings?tab=customer&edit=true'],
  ['guardrails', '/mingo/settings?edit=true', '/settings/ai-settings?tab=guardrails&edit=true'],
  [
    'device-guardrails',
    '/settings/device-guardrails?edit=true',
    '/settings/ai-settings?tab=device-guardrails&edit=true',
  ],
];

beforeEach(() => {
  mode.saas = true;
});

describe('a SaaS tenant', () => {
  it("links each tab's edit form on its own page", () => {
    for (const [tab, saas] of EDIT_LINKS) expect(aiSettingsHref({ tab, edit: true })).toBe(saas);
  });

  it('links the view when no edit is asked for', () => {
    expect(aiSettingsHref({ tab: 'mingo' })).toBe('/mingo/customization');
    expect(aiSettingsHref({ tab: 'guardrails' })).toBe('/mingo/settings');
  });
});

describe('an OSS tenant', () => {
  it("links the Settings card's page, as before", () => {
    mode.saas = false;
    for (const [tab, , oss] of EDIT_LINKS) expect(aiSettingsHref({ tab, edit: true })).toBe(oss);
    expect(aiSettingsHref({ tab: 'mingo' })).toBe('/settings/ai-settings?tab=mingo');
    expect(aiSettingsHref({ tab: 'guardrails' })).toBe('/settings/ai-settings?tab=guardrails');
  });
});
