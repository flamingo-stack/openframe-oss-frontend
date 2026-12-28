/**
 * The API key lifecycle on its page (CU-17tkuw6ebpa), over the real hook and dialogs with only the requests answered
 * here: a new key says when it expires once the backend runs roles; a key the system disabled shows why and offers only
 * what still works; an expired one is regenerated with a new expiry; and the secret is shown once, whatever happens to
 * the list around it. All of it holds while roles are not drawn and once they are (CU-17tkuw6b740); what a key's own
 * role and customers add is `api-keys-access.test.tsx`. Deleting a key that no longer works comes with roles only
 * (CU-17tkuw6j0a6).
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { toDateTimeLocalValue } from '@/lib/format-date';
import type { ApiKeyRecord } from '../../hooks/use-api-keys';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
/** `me`: the backend runs roles; `drawn`: the UI draws them, which takes the feature flag too. */
const session = vi.hoisted(() => ({
  me: { features: { roles: false } },
  drawn: false,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api-client', () => ({ apiClient: api, REQUEST_TIMEOUT_MS: 30_000 }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  backendRunsRoles: (me: { features: { roles: boolean } }) => me.features.roles,
  useAuthSession: () => ({ me: session.me }),
}));
vi.mock('@/app/hooks/use-permission-gate', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
  useRolesGate: () => (session.drawn ? 'on' : 'off'),
  useCustomerScopeGate: () => (session.drawn ? 'on' : 'off'),
}));
const readers = vi.hoisted(() => ({
  grantable: {
    access: { roles: [], everyCustomer: true, customers: [] },
    isLoading: false,
    isRefetching: false,
    refetch: async () => undefined,
  },
  customers: { options: [], isLoading: false },
}));
vi.mock('../../hooks/use-grantable-access', () => ({ useGrantableAccess: () => readers.grantable }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => readers.customers,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/api-keys',
  useSearchParams: () => new URLSearchParams(),
}));

import { ApiKeysTab } from './api-keys';

/** `/me` is one object until it is read again, as the session query keeps it. */
const signIn = (features: { roles: boolean }) => {
  session.me = { features };
};

const DAY = 24 * 60 * 60 * 1000;
const SECRET = 'ak_new.sk_only_once';
const DISABLED_BY_SYSTEM = 'This key was disabled by the system, create a new one';
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const key = (over: Partial<ApiKeyRecord> = {}): ApiKeyRecord => ({
  id: 'ak_1',
  name: 'Billing export',
  description: 'Nightly export',
  enabled: true,
  createdAt: '2026-10-01T09:30:00Z',
  updatedAt: '2026-10-01T09:30:00Z',
  expiresAt: '2027-06-01T09:30:27.123Z',
  totalRequests: 5,
  successfulRequests: 5,
  failedRequests: 0,
  ...over,
});
const ok = (data: unknown) => ({ ok: true, status: 200, data });
const refused = { ok: false, status: 500, error: 'Request failed with status 500' };
const illegalState = {
  ok: false,
  status: 409,
  error: 'This key was disabled (EXPIRED) and cannot be enabled again; create a new key',
  data: { code: 'ILLEGAL_STATE' },
};

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });

async function page(...keys: ApiKeyRecord[]) {
  api.get.mockResolvedValue(ok(keys));
  mount(<ApiKeysTab />);
  await settle();
}

/** The dialog on top. */
const dialog = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')).at(-1);
const button = (label: string, scope: ParentNode = document) =>
  Array.from(scope.querySelectorAll('button')).find(b => b.textContent?.trim() === label);

async function press(label: string, scope: ParentNode = dialog() ?? document) {
  const target = button(label, scope);
  if (!target) throw new Error(`no button "${label}"`);
  await act(async () => target.click());
  await settle();
}

async function openMenu() {
  const trigger = document.querySelector<HTMLButtonElement>('[data-no-row-click] button[aria-label="More actions"]');
  if (!trigger) throw new Error('no row menu');
  await act(async () => {
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
}
const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));

async function choose(label: string) {
  await openMenu();
  const item = menuItems().find(i => i.textContent === label);
  if (!item) throw new Error(`no menu item "${label}"`);
  await act(async () => item.click());
  await settle();
}

async function type(input: Element | null | undefined, value: string) {
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) throw new Error('no input');
  const { prototype } = input instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const nameField = () => dialog()?.querySelector('input[placeholder="Enter Name Here"]');
const descriptionField = () => dialog()?.querySelector('textarea');
const dateField = () => dialog()?.querySelector<HTMLInputElement>('input[type="datetime-local"]') ?? null;
/** The picker's options, the pressed one marked. */
const lifetimes = () =>
  Array.from(dialog()?.querySelectorAll('[role="group"] button') ?? []).map(
    b => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`,
  );
const daysAhead = (expiresAt: string) => (Date.parse(expiresAt) - Date.now()) / DAY;
const tableText = () => document.querySelector('[data-table-meta]')?.parentElement?.textContent ?? '';

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  signIn({ roles: false });
  session.drawn = false;
  vi.clearAllMocks();
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
  answerTableFlag('loading');
  window.localStorage.clear();
});

describe('creating a key', () => {
  it.each([
    ['not drawn', false],
    ['drawn', true],
  ])('roles on, %s: one of four lifetimes, a year unless another is picked, and never none', async (_state, drawn) => {
    signIn({ roles: true });
    session.drawn = drawn;
    api.post.mockResolvedValue(ok({ apiKey: key({ id: 'ak_new' }), fullKey: SECRET }));
    await page(key());
    await press('Create API Key', document);

    expect(dateField()).toBeNull();
    expect(lifetimes()).toEqual(['30 days', '90 days', '180 days', '1 year *']);
    expect(dialog()?.textContent).toContain('Every key expires; rotate before then.');

    await type(nameField(), 'Patch runner');
    await press('90 days');
    expect(lifetimes()).toEqual(['30 days', '90 days *', '180 days', '1 year']);
    await press('Create API Key');

    const [path, body] = api.post.mock.calls[0];
    expect(path).toBe('api/api-keys');
    expect(body.name).toBe('Patch runner');
    expect(daysAhead(body.expiresAt)).toBeCloseTo(90, 2);
  });

  it("roles off: today's optional date, sent as none when left empty", async () => {
    api.post.mockResolvedValue(ok({ apiKey: key({ id: 'ak_new' }), fullKey: SECRET }));
    await page(key());
    await press('Create API Key', document);

    expect(lifetimes()).toEqual([]);
    expect(dialog()?.textContent).toContain('Expiration Date (Optional)');
    await type(nameField(), 'Patch runner');
    await press('Create API Key');
    expect(api.post.mock.calls[0][1]).toEqual({ name: 'Patch runner', description: undefined, expiresAt: null });
  });
});

describe.each([
  ['not drawn', false],
  ['drawn', true],
])('roles %s', (_state, drawn) => {
  beforeEach(() => {
    signIn({ roles: drawn });
    session.drawn = drawn;
  });

  describe('a key the system disabled', () => {
    it.each([
      ['EXPIRED', 'EXPIRED', ['Details', 'Edit', 'Regenerate']],
      ['OWNER_ACCESS_REDUCED', 'ACCESS REDUCED', ['Details', 'Edit']],
      ['OWNER_REMOVED', 'OWNER REMOVED', ['Details', 'Edit']],
    ] as const)('%s: the tag names the reason, the menu has no switch', async (disabledReason, tag, items) => {
      // `enabled` can still be true: the backend works the expiry out when the key is read.
      await page(key({ disabledReason, enabled: true }));
      expect(tableText()).toContain(tag);
      expect(tableText()).not.toContain('ACTIVE');
      await openMenu();
      expect(menuItems().map(i => i.textContent)).toEqual(drawn ? [...items, 'Delete'] : items);
    });

    it('a key its owner disabled is switched on again as before', async () => {
      api.put.mockResolvedValue(ok(key()));
      await page(key({ enabled: false }));
      await choose('Enable');
      expect(api.put).toHaveBeenCalledWith('api/api-keys/ak_1', { enabled: true });
    });

    it('Details says why and what to do', async () => {
      await page(key({ disabledReason: 'OWNER_ACCESS_REDUCED', enabled: false }));
      await choose('Details');
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(DISABLED_BY_SYSTEM);
    });

    it('Details of a working key has no such note', async () => {
      await page(key());
      await choose('Details');
      expect(dialog()?.querySelector('[role="alert"]')).toBeNull();
    });

    it('Edit changes the name and leaves the expiry out of it', async () => {
      api.put.mockResolvedValue(ok(key({ name: 'Renamed', disabledReason: 'EXPIRED' })));
      await page(key({ disabledReason: 'EXPIRED' }));
      await choose('Edit');
      expect(dateField()).toBeNull();
      await type(nameField(), 'Renamed');
      await press('Save Changes');
      expect(api.put.mock.calls[0][1]).toEqual({
        name: 'Renamed',
        description: 'Nightly export',
        expiresAt: undefined,
      });
    });

    it('one that expired while the page was open: Enable says so, and the row changes', async () => {
      await page(key({ enabled: false }));
      expect(tableText()).toContain('INACTIVE');
      api.put.mockResolvedValue(illegalState);
      api.get.mockResolvedValue(ok([key({ enabled: false, disabledReason: 'EXPIRED' })]));
      await choose('Enable');
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: DISABLED_BY_SYSTEM }));
      expect(tableText()).toContain('EXPIRED');
    });
  });

  describe('regenerating a key', () => {
    const regenerated = ok({ apiKey: key({ id: 'ak_new' }), fullKey: SECRET });

    it('an active key keeps its expiry: nothing to pick, nothing sent, and the dialog says so', async () => {
      api.post.mockResolvedValue(regenerated);
      await page(key());
      await choose('Regenerate');
      expect(lifetimes()).toEqual([]);
      expect(dialog()?.textContent).toContain('The new key keeps the expiry date');
      await press('Regenerate API Key');
      expect(api.post).toHaveBeenCalledWith('api/api-keys/ak_1/regenerate', undefined);
    });

    it('an expired key gets a new expiry, with roles off too', async () => {
      api.post.mockResolvedValue(regenerated);
      await page(key({ disabledReason: 'EXPIRED', expiresAt: inDays(-2) }));
      await choose('Regenerate');
      expect(lifetimes()).toEqual(['30 days', '90 days', '180 days', '1 year *']);
      expect(dialog()?.textContent).not.toContain('will stop working immediately');
      await press('30 days');
      await press('Regenerate API Key');
      const [path, body] = api.post.mock.calls[0];
      expect(path).toBe('api/api-keys/ak_1/regenerate');
      expect(daysAhead(body.expiresAt)).toBeCloseTo(30, 2);
    });

    it.each([
      ['with no expiry', null],
      ['over a year ahead', inDays(800)],
    ])('roles on, a key %s: the new one needs an expiry', async (_name, expiresAt) => {
      signIn({ roles: true });
      await page(key({ expiresAt }));
      await choose('Regenerate');
      expect(lifetimes()).toHaveLength(4);
    });

    it('a key that expired while the dialog was open: the refusal brings the picker', async () => {
      await page(key());
      await choose('Regenerate');
      expect(lifetimes()).toEqual([]);
      api.post.mockResolvedValue({
        ok: false,
        status: 400,
        error: 'This key has expired: give the new key an expiry',
      });
      api.get.mockResolvedValue(ok([key({ disabledReason: 'EXPIRED' })]));
      await press('Regenerate API Key');
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
      expect(lifetimes()).toHaveLength(4);
    });
  });

  describe('the secret', () => {
    it('only "I have saved it" closes its dialog, and nothing shows it after that', async () => {
      api.post.mockResolvedValue(ok({ apiKey: key({ id: 'ak_new' }), fullKey: SECRET }));
      await page(key());
      await choose('Regenerate');
      await press('Regenerate API Key');

      const shown = dialog();
      expect(shown?.textContent).toContain(SECRET);
      expect(shown?.querySelector('button[aria-label="Close"]')).toBeNull();
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        shown?.parentElement?.querySelector<HTMLElement>('[aria-hidden="true"]')?.click();
      });
      await settle();
      expect(dialog()?.textContent).toContain(SECRET);

      await press('I have saved it');
      expect(document.body.textContent).not.toContain(SECRET);
      await choose('Details');
      expect(document.body.innerHTML).not.toContain(SECRET);
    });

    it('regenerate: shown even when the list cannot be read again, and the list holds the new key', async () => {
      api.post.mockResolvedValue(ok({ apiKey: key({ id: 'ak_new', name: 'Rotated' }), fullKey: SECRET }));
      await page(key());
      await choose('Regenerate');
      api.get.mockResolvedValue(refused);
      await press('Regenerate API Key');
      expect(dialog()?.textContent).toContain(SECRET);
      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
      expect(tableText()).toContain('Rotated');
      expect(tableText()).not.toContain('Billing export');
    });

    it('create: the same, with no "Create failed" for a key that exists', async () => {
      api.post.mockResolvedValue(ok({ apiKey: key({ id: 'ak_new', name: 'Patch runner' }), fullKey: SECRET }));
      await page(key());
      await press('Create API Key', document);
      await type(nameField(), 'Patch runner');
      api.get.mockResolvedValue(refused);
      await press('Create API Key');
      expect(dialog()?.textContent).toContain(SECRET);
      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
      expect(tableText()).toContain('Billing export');
      expect(tableText()).toContain('Patch runner');
    });
  });

  describe('editing a key', () => {
    it('saving the name alone sends no expiry: the field cut its seconds', async () => {
      api.put.mockResolvedValue(ok(key({ name: 'Renamed' })));
      await page(key());
      await choose('Edit');
      expect(dateField()?.value).not.toBe('');
      await type(nameField(), 'Renamed');
      await press('Save Changes');
      expect(api.put.mock.calls[0][1].expiresAt).toBeUndefined();
    });

    it('a description taken off is sent as empty: one left out would keep the old text', async () => {
      api.put.mockResolvedValue(ok(key({ description: '' })));
      await page(key());
      await choose('Edit');
      await type(descriptionField(), ' ');
      await press('Save Changes');
      expect(api.put.mock.calls[0][1].description).toBe('');
    });

    it('a date taken off is refused in the form, a new one is sent', async () => {
      api.put.mockResolvedValue(ok(key()));
      await page(key());
      await choose('Edit');
      await type(dateField(), '');
      await press('Save Changes');
      expect(api.put).not.toHaveBeenCalled();
      expect(dialog()?.textContent).toContain('Pick a date: an expiry cannot be removed');

      const next = toDateTimeLocalValue(inDays(100));
      await type(dateField(), next);
      expect(dialog()?.textContent).not.toContain('Pick a date');
      await press('Save Changes');
      expect(api.put.mock.calls[0][1].expiresAt).toBe(new Date(next).toISOString());
    });

    it('a refused save says "Update failed", and an expiry the key may no longer change leaves the form', async () => {
      await page(key());
      await choose('Edit');
      api.put.mockResolvedValue(illegalState);
      api.get.mockResolvedValue(ok([key({ disabledReason: 'EXPIRED' })]));
      await type(dateField(), toDateTimeLocalValue(inDays(100)));
      await press('Save Changes');
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Update failed', description: DISABLED_BY_SYSTEM }),
      );
      expect(dateField()).toBeNull();
    });
  });
});

describe('deleting a key', () => {
  const disabled = (over: Partial<ApiKeyRecord> = {}) => key({ enabled: false, ...over });
  const other = key({ id: 'ak_2', name: 'Patch runner' });
  const deleted = { ok: true, status: 204, data: undefined };
  /** What the backend answers for a key that is not the person's, a deleted one included. */
  const denied = { ok: false, status: 403, error: 'Access denied', data: { code: 'FORBIDDEN' } };

  beforeEach(() => {
    signIn({ roles: true });
    session.drawn = true;
  });

  it.each([
    ['an active key', 'drawn', true, key(), ['Details', 'Edit', 'Regenerate', 'Disable']],
    ['a disabled key', 'drawn', true, disabled(), ['Details', 'Edit', 'Regenerate', 'Enable', 'Delete']],
    ['an active key', 'not drawn', false, key(), ['Details', 'Edit', 'Regenerate', 'Disable']],
    ['a disabled key', 'not drawn', false, disabled(), ['Details', 'Edit', 'Regenerate', 'Enable']],
  ])('the menu of %s, roles %s', async (_key, _state, drawn, record, items) => {
    session.drawn = drawn;
    await page(record);
    await openMenu();
    expect(menuItems().map(i => i.textContent)).toEqual(items);
  });

  it.each([
    [1280, '1,280 requests used this key.'],
    [1, '1 request used this key.'],
    [0, 'No request used this key.'],
  ])('asks first, naming the key and its %d requests; Cancel sends nothing', async (totalRequests, usage) => {
    await page(disabled({ totalRequests }), other);
    await choose('Delete');
    expect(dialog()?.textContent).toContain('Delete "Billing export"?');
    expect(dialog()?.textContent).toContain(usage);
    expect(dialog()?.textContent).toContain('The key and its statistics cannot be restored.');
    await press('Cancel');
    expect(dialog()).toBeUndefined();
    expect(api.delete).not.toHaveBeenCalled();
    expect(tableText()).toContain('Billing export');
  });

  it('the key leaves the list with the answer, even when the list cannot be read again', async () => {
    api.delete.mockResolvedValue(deleted);
    await page(disabled(), other);
    await choose('Delete');
    api.get.mockResolvedValue(refused);
    await press('Delete key');
    expect(api.delete.mock.calls).toEqual([['api/api-keys/ak_1']]);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeUndefined();
    expect(tableText()).not.toContain('Billing export');
    expect(tableText()).toContain('Patch runner');
    expect(toast.mock.calls).toEqual([
      [{ title: 'API Key Deleted', description: 'Billing export was deleted.', variant: 'success' }],
    ]);
  });

  it('the last key: the page says there are none', async () => {
    api.delete.mockResolvedValue(deleted);
    await page(disabled());
    await choose('Delete');
    api.get.mockResolvedValue(ok([]));
    await press('Delete key');
    expect(document.body.textContent).toContain('No API keys yet');
  });

  it('while the request runs nothing closes the dialog or sends it again', async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.delete.mockReturnValue(new Promise(resolve => (answer = resolve)));
    await page(disabled(), other);
    await choose('Delete');
    const confirm = button('Delete key', dialog());
    await act(async () => {
      confirm?.click();
    });
    await act(async () => {
      confirm?.click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(api.delete).toHaveBeenCalledTimes(1);
    expect(dialog()?.textContent).toContain('Delete "Billing export"?');

    api.get.mockResolvedValue(ok([other]));
    answer(deleted);
    await settle();
    expect(dialog()).toBeUndefined();
  });

  it('refused: the reason is shown, and the key and its dialog stay, to try again', async () => {
    api.delete.mockResolvedValue(refused);
    await page(disabled(), other);
    await choose('Delete');
    await press('Delete key');
    expect(toast.mock.calls).toEqual([[{ title: 'Error', description: refused.error, variant: 'destructive' }]]);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(tableText()).toContain('Billing export');

    api.delete.mockResolvedValue(deleted);
    api.get.mockResolvedValue(ok([other]));
    await press('Delete key');
    expect(dialog()).toBeUndefined();
    expect(tableText()).not.toContain('Billing export');
  });

  it('refused and the list cannot be read: the refusal is shown, never "already deleted"', async () => {
    api.delete.mockResolvedValue(refused);
    await page(disabled());
    await choose('Delete');
    api.get.mockResolvedValue(refused);
    await press('Delete key');
    expect(toast.mock.calls).toEqual([[{ title: 'Error', description: refused.error, variant: 'destructive' }]]);
    expect(tableText()).toContain('Billing export');
  });

  it('deleted elsewhere meanwhile: says so instead of "Access denied", and the key leaves the list', async () => {
    api.delete.mockResolvedValue(denied);
    await page(disabled(), other);
    await choose('Delete');
    api.get.mockResolvedValue(ok([other]));
    await press('Delete key');
    expect(toast.mock.calls).toEqual([
      [{ title: 'API Key Already Deleted', description: 'Billing export is no longer in your keys.', variant: 'info' }],
    ]);
    expect(dialog()).toBeUndefined();
    expect(tableText()).not.toContain('Billing export');
  });
});
