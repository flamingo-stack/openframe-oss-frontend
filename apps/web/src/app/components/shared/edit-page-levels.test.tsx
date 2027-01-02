/**
 * An edit page sits under the record it edits (CU-17tkuw6hyv9): the header's breadcrumbs name the record, with a link
 * back to its page, and draw a bar while it is read. Without a Back button that link is the way out without saving.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantFormFrame } from '@/app/(app)/cloud-tenant-management/components/shared/tenant-form-frame';
import { ArticleFormView } from '@/app/(app)/knowledge-base/components/article-form/article-form-view';
import SoftwareActionDetailsPage from '@/app/(app)/software/actions/action/page';
import VulnerabilityDetailsPage from '@/app/(app)/software/vulnerability/page';
import { CreateEditTicketPage } from '@/app/(app)/tickets/components/create-edit/create-edit-ticket-page';
import { EditUserView } from '@/app/(app)/users/components/user-edit/edit-user-view';
import { ProfileEditView } from '@/app/(app)/users/components/user-edit/profile-edit-view';
import { InColumn, readCrumbs } from './column-crumbs.fixtures';
import { PageLoadFailure } from './page-load-failure';

const env = vi.hoisted(() => ({
  search: '',
  ticket: undefined as { title: string } | undefined,
  /** What the page's record loader hands up; undefined while it reads. */
  record: undefined as unknown,
}));

/** A page's record loader: hands up what the test loaded. */
const recordLoader = vi.hoisted(() => async () => {
  const { useLayoutEffect } = await import('react');
  return function Loader({ onResolved }: { onResolved: (record: unknown) => void }) {
    useLayoutEffect(() => {
      if (env.record) onResolved(env.record);
    });
    return null;
  };
});

vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(env.search),
}));
vi.mock('@/app/hooks/use-required-id-param', () => ({ useRequiredIdParam: () => 'CVE-2026-1' }));
vi.mock('@/app/(app)/software/components/shared/use-software-management-gate', () => ({
  useSoftwareManagementGate: () => 'on',
}));
vi.mock('@/app/(app)/software/components/vulnerability-detail/vulnerability-detail-view', () => ({
  VulnerabilityDetailView: () => <PageLoadFailure title="CVE-2026-1">{null}</PageLoadFailure>,
}));
vi.mock('@/app/(app)/software/components/action-detail/software-action-detail-view', () => ({
  SoftwareActionDetailView: () => <PageLoadFailure title="Software Install Details">{null}</PageLoadFailure>,
}));
vi.mock('@/app/(app)/tickets/components/create-edit/ticket-form-fields', () => ({ TicketFormFields: () => null }));
vi.mock('@/app/(app)/tickets/hooks/use-create-ticket-form', () => ({
  useCreateTicketForm: ({ ticketId }: { ticketId: string | null }) => ({
    form: {},
    ticket: env.ticket,
    isEditMode: ticketId !== null,
    isLoadingTicket: ticketId !== null && !env.ticket,
    handleSave: vi.fn(),
  }),
}));

vi.mock('@/app/(app)/users/components/user-edit/edit-user-record-loader', async () => ({
  EditUserRecordLoader: await recordLoader(),
}));
vi.mock('@/app/(app)/users/components/user-edit/profile-edit-record-loader', async () => ({
  ProfileEditRecordLoader: await recordLoader(),
}));
vi.mock('@/app/(app)/knowledge-base/components/article-form/article-record-loader', async () => ({
  ArticleRecordLoader: await recordLoader(),
}));
vi.mock('@/app/(app)/users/components/user-edit/use-edit-user-form', () => ({ useEditUserForm: () => ({}) }));
vi.mock('@/app/(app)/users/components/user-edit/use-profile-edit-form', () => ({ useProfileEditForm: () => ({}) }));
vi.mock('@/app/(app)/knowledge-base/components/article-form/use-article-form', () => ({
  useArticleForm: () => ({ attachments: {} }),
}));
vi.mock('@/app/(app)/users/components/user-edit/edit-user-fields', () => ({ EditUserFields: () => null }));
vi.mock('@/app/(app)/users/components/user-edit/profile-edit-fields', () => ({ ProfileEditFields: () => null }));
vi.mock('@/app/(app)/knowledge-base/components/article-form/article-form-fields', () => ({
  ArticleFormFields: () => null,
}));
vi.mock('@/components/assignments', () => ({ useAssignedItems: () => ({ isReady: false }) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  env.search = '';
  env.ticket = undefined;
  env.record = undefined;
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const levelsOf = (page: ReactNode) => {
  act(() => root.render(<InColumn>{page}</InColumn>));
  return readCrumbs(container)?.parents;
};

it('Edit Ticket sits under its ticket; a new one has no level', () => {
  env.search = 'edit=t-1';
  expect(levelsOf(<CreateEditTicketPage />)).toEqual([{ label: '', href: '/tickets/dialog?id=t-1', loading: true }]);
  env.ticket = { title: 'Printer is down' };
  expect(levelsOf(<CreateEditTicketPage />)).toEqual([{ label: 'Printer is down', href: '/tickets/dialog?id=t-1' }]);
  env.search = '';
  env.ticket = undefined;
  expect(levelsOf(<CreateEditTicketPage />)).toEqual([]);
});

it.each([
  ['Edit User', EditUserView],
  ['Edit Profile', ProfileEditView],
])('%s sits under the person', (_title, Page) => {
  const href = '/users/details?id=r-1';
  expect(levelsOf(<Page id="r-1" />)).toEqual([{ label: '', href, loading: true }]);
  env.record = { status: 'ready', record: { displayName: 'Kai Novak' } };
  expect(levelsOf(<Page id="r-1" />)).toEqual([{ label: 'Kai Novak', href }]);
});

it('Edit Article sits under its article; a new one has no level', () => {
  const href = '/knowledge-base/details?id=a-1';
  expect(levelsOf(<ArticleFormView articleId="a-1" />)).toEqual([{ label: '', href, loading: true }]);
  env.record = { values: { title: 'VPN setup' } };
  expect(levelsOf(<ArticleFormView articleId="a-1" />)).toEqual([{ label: 'VPN setup', href }]);
  expect(levelsOf(<ArticleFormView articleId={null} />)).toEqual([]);
});

it('a tenant integration form sits under its tenant; the New form has no level', () => {
  const href = '/cloud-tenant-management/details?id=c-1';
  expect(
    levelsOf(
      <TenantFormFrame title="Edit" tenant={{ id: 'c-1', loading: true }}>
        {null}
      </TenantFormFrame>,
    ),
  ).toEqual([{ label: '', href, loading: true }]);
  expect(
    levelsOf(
      <TenantFormFrame title="Edit" tenant={{ id: 'c-1', name: 'Contoso' }}>
        {null}
      </TenantFormFrame>,
    ),
  ).toEqual([{ label: 'Contoso', href }]);
  expect(levelsOf(<TenantFormFrame title="New">{null}</TenantFormFrame>)).toEqual([]);
});

it('a vulnerability and a software action sit under their own list, not only under Software', () => {
  expect(levelsOf(<VulnerabilityDetailsPage />)).toEqual([
    { label: 'Vulnerabilities', href: '/software/vulnerabilities' },
  ]);
  expect(levelsOf(<SoftwareActionDetailsPage />)).toEqual([{ label: 'Software Actions', href: '/software/actions' }]);
});

it('a page that failed to load keeps the levels its own title names', () => {
  const levels = [{ label: 'Openframe', href: '/settings/employees' }];
  expect(
    levelsOf(
      <PageLoadFailure title="Employee" levels={levels}>
        {null}
      </PageLoadFailure>,
    ),
  ).toEqual(levels);
});
