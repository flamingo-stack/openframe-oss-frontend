/**
 * Edit Mailbox's header breadcrumbs (CU-17tkuw6e71m), over the real page, a real Relay store and a fake network:
 * "Settings / Email to ticket / <address> / Edit Mailbox", the address linking to the mailbox's details; a bar while
 * the mailbox is read, and no address level for a mailbox that is not found. (The form itself:
 * edit-mailbox-view.test.tsx.)
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, Store } from 'relay-runtime';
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

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = ['editMailboxViewQuery', 'editMailboxForm_mailbox', 'editMailboxForm_query', 'mailboxDefaults_mailbox'];
  const loaded = await Promise.all(names.map(name => import(`@/__generated__/${name}.graphql.ts`)));
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  // The lib's navigation module reads its own parts from it.
  ...(await importOriginal<Record<string, unknown>>()),
  PageLayout: PageLayoutMock,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// The form's sections and its save read and write more than this page's breadcrumbs need.
vi.mock('./use-save-mailbox', () => ({ useSaveMailbox: () => ({ save: () => {}, busy: false }) }));
vi.mock('../form/mailbox-defaults-fields', () => ({ MailboxDefaultsFields: () => null }));
vi.mock('../form/block-list-fields', () => ({ BlockListFields: () => null }));
vi.mock('../sign-in/send-as-sign-in-card', () => ({ SendAsSignInCard: () => null }));

import { EditMailboxView } from './edit-mailbox-view';

const MAILBOX = {
  id: 'mailbox-1',
  setUpAt: '2026-12-01T09:30:00Z',
  supportAddress: 'support@acme.test',
  defaultOrganization: null,
  defaultStatus: null,
  defaultAssignee: null,
  provider: 'GOOGLE',
  replyState: 'READY',
  signedInAccount: null,
  sendAsSignIn: null,
};

type Answer = { data: unknown } | 'pending';

function environmentAnswering(answer: Answer) {
  const network = Network.create(() =>
    Observable.create(sink => {
      if (answer === 'pending') return;
      sink.next(answer as never);
      sink.complete();
    }),
  );
  return new Environment({ network, store: new Store(new RecordSource()) });
}

/** No Block list: one page, the last. */
const NO_BLOCK_LIST = { edges: [], pageInfo: { hasNextPage: false, endCursor: null } };

const LIST_LEVEL = { label: 'Email to ticket', href: routes.settings.emailToTicket.list };
const DETAILS = routes.settings.emailToTicket.details('mailbox-1');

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

async function open(answer: Answer) {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environmentAnswering(answer)}>
        <InColumn>
          <EditMailboxView id="mailbox-1" />
        </InColumn>
      </RelayEnvironmentProvider>,
    );
  });
}

describe('Edit Mailbox header breadcrumbs (CU-17tkuw6e71m)', () => {
  it("puts the mailbox's address between the list and the page, linking to its details", async () => {
    await open({ data: { mailbox: MAILBOX, emailBlockList: NO_BLOCK_LIST } });
    expect(readCrumbs(container)).toEqual({
      title: 'Edit Mailbox',
      titleLoading: false,
      parents: [LIST_LEVEL, { label: 'support@acme.test', href: DETAILS }],
    });
  });

  it('draws a bar for the mailbox while it is read', async () => {
    await open('pending');
    expect(readCrumbs(container)).toEqual({
      title: 'Edit Mailbox',
      titleLoading: false,
      parents: [LIST_LEVEL, { label: '', href: DETAILS, loading: true }],
    });
  });

  it('leaves the address out for a mailbox that is not found', async () => {
    await open({ data: { mailbox: null, emailBlockList: NO_BLOCK_LIST } });
    expect(readCrumbs(container)).toEqual({ title: 'Edit Mailbox', titleLoading: false, parents: [LIST_LEVEL] });
  });
});
