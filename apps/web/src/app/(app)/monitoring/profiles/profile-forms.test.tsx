import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileIncidentRule } from './profile-contract';
import { CreateProfile } from './profile-create';
import { ProfileDefaultsDialog } from './profile-defaults-dialog';
import { ProfileDetail } from './profile-detail';
import { ProfileIncidentFields } from './profile-fields';

const spies = vi.hoisted(() => ({
  create: vi.fn(),
  updateDefaults: vi.fn(),
  updateProfile: vi.fn(),
  toast: vi.fn(),
  scroll: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

const incidentRule: ProfileIncidentRule = {
  createIncident: true,
  severity: 'MEDIUM',
  createTicket: true,
  ticketStatusId: null,
  ticketAssigneeId: null,
};

const testProfile = {
  id: 'profile-1',
  name: 'Clipboard',
  organizationIds: ['customer-1'],
  incidentRule: { ...incidentRule, createTicket: false },
  payload: '<Replace/>',
  locUris: [],
  createdAt: '2026-12-08T22:00:00Z',
};

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  PageLayout: ({ children, actions }: { children: ReactNode; actions: { label: string; onClick: () => void }[] }) => (
    <>
      {actions.map(action => (
        <button key={action.label} type="button" onClick={action.onClick}>
          {action.label}
        </button>
      ))}
      {children}
    </>
  ),
  Select: ({ children, disabled }: { children: ReactNode; disabled?: boolean }) => (
    <fieldset disabled={disabled}>{children}</fieldset>
  ),
  SelectTrigger: ({ label }: { label: string }) => <legend>{label}</legend>,
  SelectContent: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
  SelectItem: ({ children }: { children: ReactNode }) => <li>{children}</li>,
  SelectValue: () => null,
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: spies.toast }),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: spies.push, replace: spies.replace }) }));
vi.mock('@/lib/scroll-to-first-invalid-field', () => ({ scrollToFirstInvalidField: spies.scroll }));
vi.mock('@/app/(app)/mingo/hooks/use-generate-with-ai-action', () => ({ useGenerateWithAiAction: () => ({}) }));
vi.mock('@/app/(app)/mingo/stores/mingo-launcher-store', () => ({ useMingoLauncherStore: {} }));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({ useOrganizationOptions: () => ({ options: [] }) }));
vi.mock('@/app/(app)/tickets/hooks/use-assignee-options', () => ({ useAssigneeOptions: () => ({ options: [] }) }));
vi.mock('@/app/(app)/tickets/statuses/hooks/use-ticket-statuses-query', () => ({
  useTicketStatusesQuery: () => ({
    data: {
      snapshot: [
        { id: 'ai', kind: 'AI_ASSISTANCE', isSystem: true, name: 'AI Handling' },
        { id: 'tech', kind: 'TECH_REQUIRED', isSystem: true, name: 'Tech Required' },
        { id: 'custom', kind: 'CUSTOM', isSystem: false, name: 'In Progress' },
        { id: 'resolved', kind: 'RESOLVED', isSystem: true, name: 'Resolved' },
      ],
    },
  }),
}));
vi.mock('@/app/components/shared', () => ({ OrgAvatar: () => null, SectionLoadError: () => null }));
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('./profiles-list', () => ({ PROFILES_HREF: '/monitoring?tab=profiles' }));
vi.mock('./profile-device-results', () => ({ ProfileDeviceResults: () => null }));
vi.mock('./use-profiles', () => ({
  useProfile: () => ({ data: testProfile, isPending: false }),
  useUpdateProfile: () => ({ mutateAsync: spies.updateProfile, isPending: false }),
  useDeleteProfile: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateProfile: () => ({ mutateAsync: spies.create, isPending: false }),
  useProfileCustomers: () => ({ data: [{ value: 'customer-1', label: 'Customer A' }] }),
  useProfileCustomerDeviceCounts: () => ({}),
  useProfileDefaults: () => ({ data: incidentRule }),
  useUpdateProfileDefaults: () => ({ mutateAsync: spies.updateDefaults, isPending: false }),
}));

describe('Windows MDM profile forms', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function button(label: string) {
    const result = Array.from(container.querySelectorAll('button')).find(item => item.textContent === label);
    if (!result) throw new Error(`Missing button ${label}`);
    return result;
  }

  function submitForm() {
    container.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('only offers initial ticket statuses the server accepts', () => {
    act(() => root.render(<ProfileIncidentFields rule={incidentRule} onChange={vi.fn()} />));
    const status = Array.from(container.querySelectorAll('fieldset')).find(field =>
      field.textContent?.startsWith('Default Status'),
    );
    expect(Array.from(status?.querySelectorAll('li') ?? [], option => option.textContent)).toEqual([
      'Tech Required',
      'In Progress',
    ]);
  });

  it('keeps severity and the ticket switch visible and disabled while incidents are off', () => {
    act(() =>
      root.render(
        <ProfileIncidentFields
          rule={{ ...incidentRule, createIncident: false, createTicket: false }}
          onChange={vi.fn()}
        />,
      ),
    );
    const severity = Array.from(container.querySelectorAll('fieldset')).find(field =>
      field.textContent?.startsWith('Severity'),
    );
    expect(severity?.disabled).toBe(true);
    const [, createTicket] = container.querySelectorAll<HTMLButtonElement>('[role="switch"]');
    expect(createTicket?.disabled).toBe(true);
  });

  it('announces an invalid customer selection and moves to the invalid field', async () => {
    act(() => root.render(<CreateProfile draft={{ name: 'Camera', payload: '<Replace/>' }} />));
    await act(async () => button('Save Profile').click());
    expect(spies.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Select at least one customer.' }));
    expect(spies.scroll).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Select at least one customer.');
    expect(spies.create).not.toHaveBeenCalled();
  });

  it('submits once when the header action and form both fire while saving', async () => {
    let finishSave: (result: { id: string }) => void = () => undefined;
    const saved = new Promise<{ id: string }>(resolve => {
      finishSave = resolve;
    });
    spies.create.mockReturnValue(saved);
    act(() =>
      root.render(<CreateProfile draft={{ name: 'Camera', payload: '<Replace/>', organizationIds: ['customer-1'] }} />),
    );

    expect(container.querySelector('form button[type="submit"]')).not.toBeNull();
    await act(async () => {
      button('Save Profile').click();
      submitForm();
    });
    await act(async () => submitForm());
    expect(spies.create).toHaveBeenCalledOnce();
    await act(async () => finishSave({ id: 'profile-1' }));
  });

  it('restores read actions after canceling a changed customer selection', async () => {
    await act(async () => root.render(<ProfileDetail id={testProfile.id} />));
    expect(button('Download .xml')).toBeDefined();
    await act(async () => button('Edit Customers').click());
    const removeCustomer = container.querySelector<HTMLButtonElement>('[aria-label="Remove"]');
    expect(removeCustomer).not.toBeNull();
    await act(async () => removeCustomer?.click());
    expect(container.querySelector<HTMLInputElement>('input[placeholder="Select Customers"]')).not.toBeNull();

    await act(async () => button('Cancel').click());

    expect(container.querySelector<HTMLInputElement>('input[placeholder="Select Customers"]')).toBeNull();
    expect(container.textContent).toContain('Customer A');
    expect(spies.updateProfile).not.toHaveBeenCalled();
    expect(button('Download .xml')).toBeDefined();
    expect(button('Remove Profile')).toBeDefined();
  });

  it('restores saved incident settings and read actions after canceling an incident-only change', async () => {
    await act(async () => root.render(<ProfileDetail id={testProfile.id} />));
    const createIncident = container.querySelector<HTMLButtonElement>('[role="switch"]');
    expect(createIncident?.getAttribute('aria-checked')).toBe('true');
    await act(async () => createIncident?.click());
    expect(createIncident?.getAttribute('aria-checked')).toBe('false');

    await act(async () => button('Cancel').click());

    expect(createIncident?.getAttribute('aria-checked')).toBe('true');
    expect(spies.updateProfile).not.toHaveBeenCalled();
    expect(button('Download .xml')).toBeDefined();
    expect(button('Remove Profile')).toBeDefined();
  });

  it('only saves changed defaults or an explicit application to the existing profiles', async () => {
    const props = { existingProfileCount: 2, onClose: vi.fn() };
    act(() => root.render(<ProfileDefaultsDialog {...props} />));
    expect(button('Save Defaults').disabled).toBe(true);
    expect(container.textContent).toContain('Apply to 2 existing custom profiles');
    act(() => container.querySelector<HTMLButtonElement>('[role="checkbox"]')?.click());
    expect(button('Save Defaults').disabled).toBe(false);
    await act(async () => button('Save Defaults').click());
    expect(spies.updateDefaults).toHaveBeenCalledWith({ rule: incidentRule, applyToExisting: true });
  });
});
