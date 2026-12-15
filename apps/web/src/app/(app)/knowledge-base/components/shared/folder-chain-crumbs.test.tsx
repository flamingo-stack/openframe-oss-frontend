/**
 * The folders above a Knowledge Base page in its header breadcrumbs (CU-17tkuw6e71m), over a real Relay store and a
 * fake network:
 * - a folder page shows the folders above it, an article page its folder too, each linking to its folder's page
 * - a bar stands for the chain while the tree loads; a tree that fails to load leaves the levels out, never the page,
 *   and another folder reads it again
 * - a move or a rename edits the records the chain reads, so it follows without a refetch
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { commitLocalUpdate, Environment, Network, Observable, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const artifacts: Record<string, unknown> = {
    folderChainCrumbsQuery: (await import('@/__generated__/folderChainCrumbsQuery.graphql')).default,
    folderTree_folder: (await import('@/__generated__/folderTree_folder.graphql')).default,
  };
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

import { KnowledgeBaseFolderCrumbs } from './folder-chain-crumbs';

const folder = (id: string, name: string, parentId: string | null) => ({ id, name, parentId });

// Engineering / Platform / Runbooks, and Guides beside Engineering at the root.
const TREE = [
  folder('eng', 'Engineering', null),
  folder('platform', 'Platform', 'eng'),
  folder('runbooks', 'Runbooks', 'platform'),
  folder('guides', 'Guides', null),
];

type Answer = { data: unknown } | Error | 'pending';

/** A store over a network that gives every request `answer` (or what `answer()` returns at that request). */
function environmentAnswering(answerOrNext: Answer | (() => Answer)) {
  const network = Network.create(() =>
    Observable.create(sink => {
      const answer = typeof answerOrNext === 'function' ? answerOrNext() : answerOrNext;
      if (answer === 'pending') return;
      if (answer instanceof Error) {
        sink.error(answer);
        return;
      }
      sink.next(answer as never);
      sink.complete();
    }),
  );
  return new Environment({ network, store: new Store(new RecordSource()) });
}

/** A page that hands the header its title and Back, as `TitleBlock` does, with the chain beside it. */
function Page({ folderId, includeFolder }: { folderId: string | null; includeFolder: boolean }) {
  useHandColumnBack({ label: 'Back', onClick: () => {} }, { title: 'The page' });
  return <KnowledgeBaseFolderCrumbs folderId={folderId} includeFolder={includeFolder} />;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function open(environment: Environment, folderId: string | null, includeFolder: boolean) {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <InColumn>
          <Page folderId={folderId} includeFolder={includeFolder} />
        </InColumn>
      </RelayEnvironmentProvider>,
    );
  });
}

const levelsOf = () => readCrumbs(container)?.parents.map(({ label, href }) => ({ label, href }));

describe('KnowledgeBaseFolderCrumbs', () => {
  it('shows a folder page the folders above it, outermost first, each linking to its folder', async () => {
    await open(environmentAnswering({ data: { knowledgeBaseFolderTree: TREE } }), 'runbooks', false);

    expect(levelsOf()).toEqual([
      { label: 'Engineering', href: routes.knowledgeBase.folder('eng') },
      { label: 'Platform', href: routes.knowledgeBase.folder('platform') },
    ]);
    expect(readCrumbs(container)?.title).toBe('The page');
  });

  it('shows an article its folder as the last level', async () => {
    await open(environmentAnswering({ data: { knowledgeBaseFolderTree: TREE } }), 'runbooks', true);

    expect(levelsOf()?.map(level => level.label)).toEqual(['Engineering', 'Platform', 'Runbooks']);
  });

  it('adds no level for a folder at the root, nor for an article at the root', async () => {
    await open(environmentAnswering({ data: { knowledgeBaseFolderTree: TREE } }), 'guides', false);
    expect(levelsOf()).toEqual([]);

    await open(environmentAnswering({ data: { knowledgeBaseFolderTree: TREE } }), null, true);
    expect(levelsOf()).toEqual([]);
  });

  it('draws one bar while the tree loads', async () => {
    await open(environmentAnswering('pending'), 'runbooks', true);

    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.knowledgeBase.list, loading: true }]);
  });

  it('leaves the levels out when the tree fails to load, and keeps the page', async () => {
    // React reports the error the boundary caught.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await open(environmentAnswering(new Error('Network down')), 'runbooks', true);

    expect(readCrumbs(container)).toMatchObject({ title: 'The page', parents: [] });
  });

  it('reads the tree again for another folder after a failed load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let answer: Answer = new Error('Network down');
    const environment = environmentAnswering(() => answer);
    await open(environment, 'runbooks', true);
    expect(levelsOf()).toEqual([]);

    answer = { data: { knowledgeBaseFolderTree: TREE } };
    await open(environment, 'platform', true);
    expect(levelsOf()?.map(level => level.label)).toEqual(['Engineering', 'Platform']);
  });

  it('follows a move and a rename made while the page is open', async () => {
    const environment = environmentAnswering({ data: { knowledgeBaseFolderTree: TREE } });
    await open(environment, 'runbooks', true);

    // What moveToFolder's answer (id, parentId) and a rename (id, name) write to the store.
    await act(async () => {
      commitLocalUpdate(environment, store => {
        store.get('runbooks')?.setValue('guides', 'parentId');
        store.get('guides')?.setValue('Handbooks', 'name');
      });
    });

    expect(levelsOf()?.map(level => level.label)).toEqual(['Handbooks', 'Runbooks']);
  });
});
