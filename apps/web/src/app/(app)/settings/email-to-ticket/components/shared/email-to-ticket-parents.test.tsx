/**
 * The Email to ticket pages under the list, their header breadcrumbs (CU-17tkuw6dnq7): Tickets on Hold and every
 * mailbox page (new, details, edit) sit under the list, named as the list titles itself.
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does. A declaration, not imported in
// the factories: the lib's navigation module imports its own `components/ui`.
function PageLayoutMock({
  children,
  title,
  loading,
  backButton,
}: {
  children?: ReactNode;
  title?: string;
  loading?: boolean;
  backButton?: Back;
}) {
  useHandColumnBack(backButton, { title, loading });
  return <div>{children}</div>;
}

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The lib's navigation module reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  PageLayout: PageLayoutMock,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  CURSOR_PAGER_KEYS: [],
  useApiParams: () => ({ params: { search: '', reason: [] }, setParam: () => {} }),
}));
vi.mock('@/app/components/shared/search-toolbar', () => ({ SearchToolbar: () => null }));
vi.mock('@/app/components/shared/table-layout-scope', () => ({
  TableLayoutScope: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('@/app/hooks/use-search-param', () => ({ useSearchParam: () => ({ search: '', setSearch: () => {} }) }));
vi.mock('@/app/hooks/use-sticky-toolbar', () => ({
  useStickyToolbar: () => ({ toolbarRef: null, containerStyle: {}, stickyHeaderOffset: 0 }),
}));
vi.mock('../held/held-emails-table', () => ({ HeldEmailsTable: () => null }));

import { HeldEmailsView } from '../held/held-emails-view';
import { MailboxPageFrame } from './mailbox-page-frame';

const LIST_LEVEL = { label: 'Email to ticket', href: routes.settings.emailToTicket.list };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

describe('Email to ticket header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('Tickets on Hold sits under the list', () => {
    render(<HeldEmailsView />);
    expect(readCrumbs(container)).toEqual({ title: 'Tickets on Hold', titleLoading: false, parents: [LIST_LEVEL] });
  });

  it('a mailbox page sits under the list', () => {
    render(
      <MailboxPageFrame title="New Mailbox">
        <p>form</p>
      </MailboxPageFrame>,
    );
    expect(readCrumbs(container)).toEqual({ title: 'New Mailbox', titleLoading: false, parents: [LIST_LEVEL] });
  });

  it('a mailbox page sits under the list while it loads', () => {
    render(
      <MailboxPageFrame title="Mailbox" loading>
        <p>form</p>
      </MailboxPageFrame>,
    );
    expect(readCrumbs(container)).toEqual({ title: 'Mailbox', titleLoading: true, parents: [LIST_LEVEL] });
  });
});
