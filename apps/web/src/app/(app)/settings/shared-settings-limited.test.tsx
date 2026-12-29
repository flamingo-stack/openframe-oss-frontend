/**
 * The settings every customer shares (CU-17tkuw6b742), over the real gates, session and flags: a person limited to some
 * customers reads them, and neither Edit Settings nor a link to the edit form (`?edit=true`) opens the form. With every
 * customer, or either flag off, both do. Whoever has no Settings Manage is not this file's: the pages' own tests.
 */

import { act, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const url = vi.hoisted(() => ({ search: '' }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// With roles off Branding is an admin's to edit.
vi.mock('@/app/hooks/use-admin-gate', () => ({ useAdminGate: () => 'admin' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/device-guardrails',
  useSearchParams: () => new URLSearchParams(url.search),
}));
// The forms themselves: which one is drawn is all this file reads.
vi.mock('./ai-settings/components/device-guardrails/device-guardrails-tab', () => ({
  DEVICE_GUARDRAILS_FORM_ID: 'form',
  DeviceGuardrailsTab: ({ isEditMode }: { isEditMode: boolean }) => <p>{isEditMode ? 'the form' : 'the settings'}</p>,
}));
vi.mock('./branding/components/branding-editor', () => ({ BrandingEditor: () => <p>the form</p> }));
vi.mock('./branding/components/branding-overview', () => ({ BrandingOverview: () => <p>the settings</p> }));
vi.mock('./branding/hooks/use-branding', () => ({
  useBranding: () => ({ branding: null, hasData: true, error: null, isOffline: false, refetch: () => undefined }),
}));
vi.mock('./ai-settings/hooks/use-client-view', () => ({
  useClientView: () => ({ view: null, hasData: true, error: null, isOffline: false, refetch: () => undefined }),
}));
vi.mock('./branding/hooks/use-branding-draft', async () => {
  const { useState } = await import('react');
  return {
    useBrandingDraft: () => {
      const [isEditing, setIsEditing] = useState(false);
      return { isEditing, startEditing: () => setIsEditing(true), canSave: true, preview: {}, isOpenFrame: true };
    },
  };
});

import { EditLinkGate } from '@/app/components/access/edit-link-gate';
import { BrandingView } from './branding/components/branding-view';
import { DeviceGuardrailsView } from './device-guardrails/device-guardrails-view';

const FLAGS = { 'branding-settings': true, roles: true, 'roles-customer-scope': true };
const REASON = 'Needs access to every customer';

const text = () => document.body.textContent ?? '';
const edits = () => [...document.querySelectorAll('button')].filter(b => b.textContent?.trim() === 'Edit Settings');
const isOff = (button: HTMLButtonElement) => button.disabled || button.getAttribute('aria-disabled') === 'true';
/** The reasons the keyboard reads on Edit Settings, in the header and wherever else it is drawn. */
const reasons = () =>
  [...document.querySelectorAll<HTMLElement>('span[tabindex="0"]')]
    .filter(box => box.textContent === 'Edit Settings')
    .map(box => {
      act(() => box.focus());
      const reason = document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent;
      act(() => box.blur());
      return reason;
    });

const PAGES: { name: string; page: ReactElement }[] = [
  { name: 'the AI settings pages', page: <DeviceGuardrailsView /> },
  { name: 'Branding', page: <BrandingView /> },
];
const linked = (
  <EditLinkGate permission="SETTINGS_MANAGE">
    <DeviceGuardrailsView />
  </EditLinkGate>
);

/** Who is not limited, and so sees what they see today. */
const UNLIMITED: [string, () => void][] = [
  ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
  ['limited, the customer scope off', () => answerFeatureFlags({ ...FLAGS, 'roles-customer-scope': false })],
  ['limited, roles off', () => answerFeatureFlags({ ...FLAGS, roles: false })],
];

beforeEach(() => {
  url.search = '';
  person.me = limitedTo('own');
  answerFeatureFlags(FLAGS);
});
afterEach(unmountAll);

describe.each(PAGES)('$name', ({ page }) => {
  it('limited: the settings are read, Edit Settings is disabled with the reason', () => {
    mount(page);
    expect(text()).toContain('the settings');
    expect(edits().length).toBeGreaterThan(0);
    expect(edits().every(isOff)).toBe(true);
    expect(new Set(reasons())).toEqual(new Set([REASON]));
    act(() => edits()[0].click());
    expect(text()).not.toContain('the form');
  });

  it.each(UNLIMITED)('%s: Edit Settings opens the form', (_name, change) => {
    change();
    mount(page);
    act(() => edits()[0].click());
    expect(text()).toContain('the form');
  });
});

describe('a link to the edit form', () => {
  it('limited: says why, and leads to the settings to read', () => {
    url.search = 'tab=fae&edit=true';
    mount(linked);
    expect(document.querySelector('h1')?.textContent).toBe(REASON);
    const readOnly = [...document.querySelectorAll('a')].find(link => link.textContent === 'View settings');
    expect(readOnly?.getAttribute('href')).toBe('/settings/device-guardrails?tab=fae');
    expect(text()).not.toContain('the form');
  });

  it('limited: without `edit` the page opens', () => {
    url.search = 'tab=fae';
    mount(linked);
    expect(text()).toContain('the settings');
  });

  it.each(UNLIMITED)('%s: opens the form', (_name, change) => {
    change();
    url.search = 'edit=true';
    mount(linked);
    expect(text()).toContain('the form');
  });
});
