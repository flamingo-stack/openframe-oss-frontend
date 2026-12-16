import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import type { ProfileIncidentRule } from './profile-contract';
import { CreateProfileForm } from './profile-create-form';
import { ProfileDetailContent } from './profile-detail-content';
import { EditProfileForm } from './profile-edit-form';
import { ProfileIncidentFields } from './profile-incident-fields';
import type { Profile } from './profile-record';

const spies = vi.hoisted(() => ({
  create: vi.fn(),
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

const testProfile: Profile = {
  id: 'profile-1',
  name: 'Clipboard',
  organizationIds: ['customer-1'],
  incidentRule: { ...incidentRule, createTicket: false },
  payload: '<Replace/>',
  locUris: [],
  createdAt: asInstant('2026-12-08T22:00:00Z'),
  createdBy: 'user-1',
  verified: 2,
  verifying: 0,
  pending: 1,
  failed: 0,
};

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  PageLayout: ({
    children,
    actions,
  }: {
    children: ReactNode;
    actions: { label: string; onClick: () => void; disabled?: boolean }[];
  }) => (
    <>
      {actions.map(action => (
        <button key={action.label} type="button" disabled={action.disabled} onClick={action.onClick}>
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
vi.mock('@/app/components/shared/confirm-dialog', () => ({
  ConfirmDialog: ({
    title,
    description,
    confirmLabel,
  }: {
    title: string;
    description: string;
    confirmLabel: string;
  }) => (
    <div role="dialog">
      <h2>{title}</h2>
      <p>{description}</p>
      <button type="button">{confirmLabel}</button>
    </div>
  ),
}));
vi.mock('@/app/hooks/use-users-by-id', () => ({ useUsersById: () => ({ users: new Map() }) }));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('./profile-device-results', () => ({ ProfileDeviceResults: () => null }));
vi.mock('./use-profile-mutations', () => ({
  useUpdateProfile: () => ({ commit: spies.updateProfile, isPending: false }),
  useDeleteProfile: () => ({ commit: vi.fn(), isPending: false }),
  useCreateProfile: () => ({ commit: spies.create, isPending: false }),
}));
vi.mock('./use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [{ value: 'customer-1', label: 'Customer A' }], isLoading: false }),
  useProfileCustomerDeviceCounts: () => new Map(),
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

  it('associates the visible labels with the name and file fields', () => {
    act(() => root.render(<CreateProfileForm defaults={incidentRule} />));

    const name = container.querySelector<HTMLInputElement>('input[name="name"]');
    const payload = container.querySelector<HTMLTextAreaElement>('textarea[name="payload"]');
    expect(Array.from(name?.labels ?? [], label => label.textContent)).toContain('Name');
    expect(Array.from(payload?.labels ?? [], label => label.textContent)).toContain('File content');
  });

  it('associates validation errors with the name and file fields', async () => {
    act(() => root.render(<CreateProfileForm defaults={incidentRule} />));
    await act(async () => button('Save Profile').click());

    const name = container.querySelector<HTMLInputElement>('input[name="name"]');
    const payload = container.querySelector<HTMLTextAreaElement>('textarea[name="payload"]');
    expect(name?.getAttribute('aria-invalid')).toBe('true');
    expect(payload?.getAttribute('aria-invalid')).toBe('true');
    const nameError = document.getElementById(name?.getAttribute('aria-describedby') ?? '');
    const payloadError = document.getElementById(payload?.getAttribute('aria-describedby') ?? '');
    expect(nameError?.getAttribute('role')).toBe('alert');
    expect(nameError?.textContent).toBe('Enter a profile name.');
    expect(payloadError?.getAttribute('role')).toBe('alert');
    expect(payloadError?.textContent).toBe('Upload or paste Windows SyncML XML.');
  });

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
    act(() =>
      root.render(<CreateProfileForm defaults={incidentRule} draft={{ name: 'Camera', payload: '<Replace/>' }} />),
    );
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
      root.render(
        <CreateProfileForm
          defaults={incidentRule}
          draft={{ name: 'Camera', payload: '<Replace/>', organizationIds: ['customer-1'] }}
        />,
      ),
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

  it('refuses a file that is not XML before it reaches the API', async () => {
    act(() =>
      root.render(
        <CreateProfileForm
          defaults={incidentRule}
          draft={{ name: 'Camera', payload: '<Replace><Item>', organizationIds: ['customer-1'] }}
        />,
      ),
    );
    expect(container.textContent).toContain("Can't add this profile");
    expect(container.textContent).toContain('The file must be valid XML.');
    expect(button('Save Profile').disabled).toBe(true);
    await act(async () => submitForm());
    expect(spies.create).not.toHaveBeenCalled();
  });

  it('edits the customers and the incident rule, and keeps the name and the file as they are', async () => {
    spies.updateProfile.mockResolvedValue({});
    await act(async () =>
      root.render(
        <EditProfileForm
          id={testProfile.id}
          record={{ profile: testProfile, rule: { ...incidentRule, createTicket: false } }}
        />,
      ),
    );
    expect(container.querySelector<HTMLInputElement>('input[name="name"]')?.readOnly).toBe(true);
    expect(container.querySelector<HTMLTextAreaElement>('textarea[name="payload"]')?.readOnly).toBe(true);
    expect(button('Upload .xml').disabled).toBe(true);
    await act(async () => button('Save Changes').click());
    expect(spies.updateProfile).toHaveBeenCalledWith({
      id: testProfile.id,
      organizationIds: testProfile.organizationIds,
      incidentRule: testProfile.incidentRule,
    });
    expect(spies.replace).toHaveBeenCalledWith('/monitoring/profiles/details?id=profile-1');
  });

  it('asks before deleting, saying how many devices are asked to drop the setting', async () => {
    await act(async () => root.render(<ProfileDetailContent id={testProfile.id} profile={testProfile} />));
    expect(container.textContent).not.toContain('Download .xml');
    await act(async () => button('Delete Profile').click());
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog?.querySelector('h2')?.textContent).toBe('Delete “Clipboard”?');
    expect(dialog?.textContent).toContain('OpenFrame asks 3 devices to delete the setting at their next check-in.');
  });
});
