/**
 * The company's name and website where they are changed (RBAC customer scope, CU-17tkuw6b742), over the real gates: every
 * customer shares them, so a person limited to some of them reads both and changes neither, with the reason on each
 * control. Nobody is stuck in the first setup, and with the flags off, or with every customer, nothing changes. The logo
 * beside them has its own test (`tenant-logo-uploader.test.tsx`).
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const person = vi.hoisted((): TestPerson => ({ me: null }));
const tenant = vi.hoisted(() => ({
  data: { name: 'Acme', website: 'acme.test', image: null },
  save: vi.fn(),
  saveAsync: vi.fn(async () => undefined),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('../hooks/use-tenant-info', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTenantInfo: () => ({ data: tenant.data }),
  useUpdateTenantInfo: () => ({ isPending: false, mutate: tenant.save, mutateAsync: tenant.saveAsync }),
}));
vi.mock('./profile-card', () => ({ ProfileCard: () => null }));

import { MspSetupStep } from '../../onboarding/components/msp-setup-step';
import { OrganizationStep } from '../../setup/steps/organization-step';
import { AccountSettingsCard } from './account-settings-card';

const ROLES = { roles: true, 'roles-customer-scope': true };
const REASON = 'Needs access to every customer';

const goOn = vi.fn();

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 10))));

async function open(page: ReactElement) {
  mount(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>);
  await settle();
}

const buttons = (name: string) =>
  [...document.querySelectorAll('button')].filter(
    element => element.getAttribute('aria-label') === name || element.textContent?.trim() === name,
  );
const press = (name: string) => act(async () => buttons(name)[0]?.click());
const textFields = () =>
  [...document.querySelectorAll<HTMLInputElement>('input:not([type="file"])')].map(field => [
    field.value,
    field.disabled,
  ]);
/** The reason as the keyboard reads it: from the focusable box around the disabled control. */
function reasonOf(control: Element | undefined) {
  const box = control?.closest<HTMLElement>('span[tabindex="0"]');
  if (!box) return null;
  act(() => box.focus());
  const reason = document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent;
  act(() => box.blur());
  return reason;
}
const reasons = () =>
  [
    ...document.querySelectorAll('input:not([type="file"])'),
    ...buttons('Continue'),
    ...buttons('Save Organization'),
  ].map(reasonOf);

/** Who is not limited, and so sees what they see today. */
const UNLIMITED: [string, () => void][] = [
  ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
  ['limited, the customer scope off', () => answerFeatureFlags({ roles: true, 'roles-customer-scope': false })],
  ['limited, roles off', () => answerFeatureFlags({ roles: false, 'roles-customer-scope': true })],
  ['not known yet whether limited', () => useFeatureFlagsStore.getState().reset()],
];

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  person.me = limitedTo('own');
  answerFeatureFlags(ROLES);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe('Edit Organization on the Settings page', () => {
  const card = <AccountSettingsCard onEditProfile={() => undefined} />;

  it('limited: disabled with the reason at both widths, opens nothing, and the row still shows the company', async () => {
    await open(card);
    const edits = buttons('Edit Organization');
    expect(edits.map(edit => edit.disabled)).toEqual([true, true]);
    expect(edits.map(reasonOf)).toEqual([REASON, REASON]);
    await press('Edit Organization');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(textFields()).toEqual([]);
    expect(document.body.textContent).toContain('Acme');
    expect(document.body.textContent).toContain('acme.test');
  });

  it('limited, and no Manage on Settings either: the role is the reason', async () => {
    person.me = { ...limitedTo('own'), permissions: everythingBut('SETTINGS_MANAGE').permissions };
    await open(card);
    expect(buttons('Edit Organization').map(reasonOf)).toEqual([
      'Needs Manage on Settings',
      'Needs Manage on Settings',
    ]);
  });

  it.each(UNLIMITED)('%s: opens the dialog and saves', async (_name, change) => {
    change();
    await open(card);
    await press('Edit Organization');
    await settle();
    expect(textFields()).toEqual([
      ['Acme', false],
      ['acme.test', false],
    ]);
    await press('Update Organization');
    expect(tenant.saveAsync).toHaveBeenCalledExactlyOnceWith({ name: 'Acme', website: 'acme.test' });
  });
});

const STEPS = [
  {
    name: 'the setup page',
    page: <OrganizationStep onSkip={goOn} onSaved={() => undefined} persisting={false} />,
    save: 'Continue',
    leave: 'Skip this Step',
  },
  {
    name: 'the onboarding step',
    page: <MspSetupStep onComplete={goOn} />,
    save: 'Save Organization',
    leave: 'Mark as Complete',
  },
];

describe.each(STEPS)('the first setup, $name', ({ page, save, leave }) => {
  it('limited: both fields and the save are disabled with the reason, and nothing is sent', async () => {
    await open(page);
    expect(textFields()).toEqual([
      ['Acme', true],
      ['acme.test', true],
    ]);
    expect(buttons(save).map(button => button.disabled)).toEqual([true]);
    expect(reasons()).toEqual([REASON, REASON, REASON]);
    await press(save);
    expect(tenant.save).not.toHaveBeenCalled();
  });

  it('limited: the step can still be left', async () => {
    await open(page);
    await press(leave);
    expect(goOn).toHaveBeenCalledOnce();
  });

  it.each(UNLIMITED)('%s: saves the name and the website', async (_name, change) => {
    change();
    await open(page);
    expect(textFields()).toEqual([
      ['Acme', false],
      ['acme.test', false],
    ]);
    expect(reasons()).toEqual([null, null, null]);
    await press(save);
    expect(tenant.save).toHaveBeenCalledExactlyOnceWith({ name: 'Acme', website: 'acme.test' }, expect.anything());
  });
});
