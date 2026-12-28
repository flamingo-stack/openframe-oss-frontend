/**
 * The company's logo in the places it is set (RBAC customer scope, CU-17tkuw6b742), over the real gates: every customer
 * sees it, so a person limited to some of them can neither pick, drop, replace nor remove one, and reads why. The name
 * and the website beside it stay theirs, and with the flags off, or with every customer, nothing changes.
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
const upload = vi.hoisted(() => ({
  uploadWithAuth: vi.fn(async () => '/api/tenant/image'),
  deleteWithAuth: vi.fn(async () => undefined),
}));
const tenant = vi.hoisted(() => ({
  data: { name: 'Acme', website: 'acme.test', image: null as { imageUrl: string; hash: string } | null },
  save: vi.fn(),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('@/lib/upload-with-auth', () => upload);
vi.mock('../hooks/use-tenant-info', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTenantInfo: () => ({ data: tenant.data }),
  useUpdateTenantInfo: () => ({ isPending: false, mutate: tenant.save }),
}));

import { MspSetupStep } from '../../onboarding/components/msp-setup-step';
import { OrganizationStep } from '../../setup/steps/organization-step';
import { EditOrganizationModal } from './edit-organization-modal';

const LOGO = { imageUrl: 'https://images.test/logo.png', hash: '1' };
const ROLES = { roles: true, 'roles-customer-scope': true };
const REASON = 'Needs access to every customer';
const MB = 1024 * 1024;

const saveOrganization = vi.fn(async () => undefined);

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 10))));

/** The modal is seeded as it opens. */
async function openModal(page: ReturnType<typeof mount>, wrap: (page: ReactElement) => ReactElement) {
  const modal = (isOpen: boolean) => (
    <EditOrganizationModal
      isOpen={isOpen}
      onClose={() => undefined}
      organization={tenant.data}
      onSave={saveOrganization}
      isSaving={false}
    />
  );
  page.rerender(wrap(modal(false)));
  page.rerender(wrap(modal(true)));
  await settle();
}

const PLACES = {
  'Edit Organization': null,
  'the setup page': <OrganizationStep onSkip={() => undefined} onSaved={() => undefined} persisting={false} />,
  'the onboarding step': <MspSetupStep />,
};
type Place = keyof typeof PLACES;

async function open(place: Place) {
  const client = new QueryClient();
  const wrap = (page: ReactElement) => <QueryClientProvider client={client}>{page}</QueryClientProvider>;
  const page = mount(wrap(PLACES[place] ?? <i />));
  if (!PLACES[place]) await openModal(page, wrap);
  await settle();
}

const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]');
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    element => element.getAttribute('aria-label') === name || element.textContent?.trim() === name,
  );
const textFields = () => [...document.querySelectorAll<HTMLInputElement>('input:not([type="file"])')];
const png = (size = 1) => new File([new Uint8Array(size)], 'logo.png', { type: 'image/png' });

async function drop(file = png()) {
  const zone = fileInput()?.nextElementSibling;
  if (!zone) throw new Error('no logo field');
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } });
  await act(async () => void zone.dispatchEvent(event));
  await settle();
}

/** The reason as the keyboard reads it: from the focusable box around the disabled control. */
function reason() {
  const box = [...document.querySelectorAll<HTMLElement>('span[tabindex="0"]')].find(element =>
    element.querySelector('input[type="file"]'),
  );
  if (!box) return null;
  act(() => box.focus());
  return document.getElementById(box.getAttribute('aria-describedby') ?? '')?.textContent;
}

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  tenant.data = { name: 'Acme', website: 'acme.test', image: null };
  person.me = limitedTo('own');
  answerFeatureFlags(ROLES);
});
afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

describe.each(Object.keys(PLACES) as Place[])('the logo on %s', place => {
  it('limited: says why, and takes neither a picked nor a dropped file', async () => {
    await open(place);
    expect(fileInput()?.disabled).toBe(true);
    expect(reason()).toBe(REASON);
    await drop();
    expect(upload.uploadWithAuth).not.toHaveBeenCalled();
    expect(textFields().map(field => [field.value, field.disabled])).toEqual([
      ['Acme', false],
      ['acme.test', false],
    ]);
  });

  it('limited: a logo that is there is shown, and can be neither replaced nor removed', async () => {
    tenant.data.image = LOGO;
    await open(place);
    expect(document.querySelector(`img[src^="${LOGO.imageUrl}"]`)).not.toBeNull();
    expect(button('Replace image')?.disabled).toBe(true);
    expect(button('Remove image')?.disabled).toBe(true);
    await act(async () => button('Remove image')?.click());
    await drop();
    expect(upload.deleteWithAuth).not.toHaveBeenCalled();
    expect(upload.uploadWithAuth).not.toHaveBeenCalled();
  });

  it.each([
    ['with every customer', () => void (person.me = { ...everythingBut(), customers: { all: true, items: [] } })],
    ['limited, the customer scope off', () => answerFeatureFlags({ roles: true, 'roles-customer-scope': false })],
    ['limited, roles off', () => answerFeatureFlags({ roles: false, 'roles-customer-scope': true })],
    ['not known yet whether limited', () => useFeatureFlagsStore.getState().reset()],
  ])('%s: takes a dropped file, with no reason on it', async (_name, change) => {
    change();
    await open(place);
    expect(fileInput()?.disabled).toBe(false);
    expect(reason()).toBeNull();
    await drop();
    expect(upload.uploadWithAuth).toHaveBeenCalledTimes(1);
  });

  it('takes a file of up to 5 MB', async () => {
    person.me = everythingBut();
    await open(place);
    await drop(png(5 * MB + 1));
    expect(upload.uploadWithAuth).not.toHaveBeenCalled();
    await drop(png(5 * MB));
    expect(upload.uploadWithAuth).toHaveBeenCalledTimes(1);
  });
});

it('Edit Organization still saves the name and the website of a limited person', async () => {
  await open('Edit Organization');
  await act(async () => {
    const [name] = textFields();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(name, 'Acme IT');
    name.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('Update Organization')?.click());
  expect(saveOrganization).toHaveBeenCalledExactlyOnceWith({ name: 'Acme IT', website: 'acme.test' });
});
