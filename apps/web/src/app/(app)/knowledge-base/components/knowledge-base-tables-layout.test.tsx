/**
 * The knowledge base tables in their two layouts: a level's items, the Assigned Articles tab of a customer or a
 * device, and the archive.
 *
 * Card rows (the app's table flag off) are locked as markup: those snapshots were recorded BEFORE the tables learned
 * the grid layout, and that change left them untouched. Update one only for a change that means to alter the card
 * rows. Paging on the server did: the row above the table holds the page's range and First · Prev · Next, in place of
 * the header's count and the infinite scroll's footer.
 *
 * The grid (the flag on): the lib's grid table with the gear of its saved column settings, the row menu and the open
 * action as action columns, and the lib's cell in every data cell that has content (a folder's date is empty): its
 * text (and a draft's or an archived article's tag) on the first line, its detail (the folder and the summary, the
 * time of a date) on a second line under it when it has one. A level's items and the archive are their page's scroll
 * area; the Assigned Articles tab is a section of a longer page.
 *
 * Every table is mounted through its own reader: the queries answer from `ANSWER` below.
 */

import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import {
  fixedViewport,
  gridBodyText,
  gridColumnLines,
  gridLineParts,
  gridColumns,
  gridRoot,
  handBuiltStacks,
  loadingHeaderCells,
  metaRow,
  saveHiddenColumn,
  settingsGear,
  setTableGridFlag,
  stubTableBrowserApis,
} from '@/app/components/shared/table-grid-flag.fixtures';
import { firstPagePager, firstPageProps, firstPageVariables } from '@/app/hooks/cursor-pager.fixtures';
import { ArchivedArticlesTable } from './archive/archived-articles-table';
import { AssignedArticlesTable } from './assigned-articles/assigned-articles-table';
import { KnowledgeBaseItemsTable } from './item-list/knowledge-base-items-table';
import { KNOWLEDGE_BASE_PAGE_SIZE } from './shared/knowledge-base-item-columns';

// A time of day is printed in the viewer's zone: the snapshots are the same on every machine.
vi.hoisted(() => {
  process.env.TZ = 'UTC';
});

const NO_NEXT = { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null };

const FOLDER = {
  id: 'kb-1',
  type: 'FOLDER',
  name: 'Onboarding',
  status: null,
  summary: null,
  createdAt: '2026-01-10T09:30:00Z',
  updatedAt: '2026-01-10T09:30:00Z',
  parent: null,
};
const ARTICLE = {
  id: 'kb-2',
  type: 'ARTICLE',
  name: 'Reset a user password',
  status: 'PUBLISHED',
  summary: 'Steps for the service desk when a user is locked out of their account',
  createdAt: '2026-01-12T14:05:00Z',
  updatedAt: '2026-01-13T08:00:00Z',
  parent: { name: 'Onboarding' },
};
const DRAFT = {
  id: 'kb-3',
  type: 'ARTICLE',
  name: 'VPN setup',
  status: 'DRAFT',
  summary: null,
  createdAt: '2026-01-14T16:45:00Z',
  updatedAt: '2026-01-14T16:45:00Z',
  parent: null,
};
const ARCHIVED = { ...ARTICLE, id: 'kb-4', name: 'Old printer guide', status: 'ARCHIVED' };

const edges = (...nodes: object[]) => nodes.map(node => ({ node }));

/**
 * What every query of these tables answers: one stable record (the readers keep its identity), each table reading its
 * own field of it.
 */
const ANSWER = {
  knowledgeBaseItems: { filteredCount: 3, pageInfo: NO_NEXT, edges: edges(FOLDER, ARTICLE, DRAFT) },
  archivedArticles: { filteredCount: 1, pageInfo: NO_NEXT, edges: edges(ARCHIVED) },
};

// A fragment reference IS its data here, and every query answers `ANSWER`: a table reads its rows from that object.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  readInlineData: (_fragment: unknown, key: unknown) => key,
  useLazyLoadQuery: () => ANSWER,
  useMutation: () => [() => {}, false],
  useRelayEnvironment: () => ({}),
  fetchQuery: () => ({ subscribe: () => {} }),
  commitMutation: () => {},
  commitLocalUpdate: () => {},
}));
// A table's pager and refresh picker come from its page's pager (`usePagedTable`): here, a first page that never moves.
vi.mock('@/app/hooks/use-paged-table', async () => {
  const fixtures = await import('@/app/hooks/cursor-pager.fixtures');
  return {
    usePagedTable: () => ({ pager: fixtures.FIRST_PAGE_FOOTER, refresh: undefined }),
    useLoadingPagedTable: () => ({ pager: null, refresh: undefined }),
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/knowledge-base',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/(app)/mingo/stores/mingo-created-entities-store', () => ({ useMingoCreatedEpoch: () => 0 }));
// The row menus need Manage on the knowledge base (RBAC): met unless a test takes it away, so the tables draw as
// without it.
const manage = vi.hoisted(() => ({ met: true }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: () => ({ met: manage.met, reason: 'Needs Manage on Knowledge base' }),
}));
// The row dialogs read their own data and open only on a click.
vi.mock('./item-list/knowledge-base-item-dialogs', () => ({ KnowledgeBaseItemDialogs: () => null }));
vi.mock('./dialogs/unarchive-article-modal', () => ({ UnarchiveArticleModal: () => null }));

const noop = () => {};
const OFFSET = 'top-[72px]';
const ROOT = { parentId: null, search: '', tagIds: [] };
const CUSTOMER = { targetType: 'ORGANIZATION', targetId: 'T3JnYW5pemF0aW9uOm9yZy0x' } as const;

/** The page props of a top-level list on its first page. */
const FIRST_PAGE = {
  pager: firstPagePager(KNOWLEDGE_BASE_PAGE_SIZE),
  pageVariables: firstPageVariables(KNOWLEDGE_BASE_PAGE_SIZE),
};

const items = (listing: { parentId: string | null; search: string; tagIds: string[] } = ROOT) => (
  <KnowledgeBaseItemsTable
    {...FIRST_PAGE}
    listing={listing}
    isPending={false}
    onEmptyChange={noop}
    stickyHeaderOffset={OFFSET}
  />
);
const assigned = () => (
  <AssignedArticlesTable
    {...firstPageProps(KNOWLEDGE_BASE_PAGE_SIZE, 'articles')}
    target={CUSTOMER}
    listing={{ search: '', tagIds: [] }}
    isPending={false}
    onChanged={noop}
    onEmptyChange={noop}
    stickyHeaderOffset={OFFSET}
  />
);
const archive = () => (
  <ArchivedArticlesTable {...FIRST_PAGE} search="" tagIds={[]} isPending={false} stickyHeaderOffset={OFFSET} />
);

beforeAll(stubTableBrowserApis);
afterEach(() => {
  unmountAll();
  window.localStorage.clear();
  setTableGridFlag('loading');
  manage.met = true;
});

describe('knowledge base tables, card rows (the flag off)', () => {
  it('a level’s items', () => {
    setTableGridFlag('off');
    const { container } = mount(items());
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });

  it('a search: every row says its folder', () => {
    setTableGridFlag('off');
    const { container } = mount(items({ parentId: null, search: 'password', tagIds: [] }));
    expect(container).toMatchSnapshot();
  });

  it('a level’s items, loading', () => {
    setTableGridFlag('off');
    const { container } = mount(<LoadingScope>{items()}</LoadingScope>);
    expect(container).toMatchSnapshot();
  });

  it('the Assigned Articles tab', () => {
    setTableGridFlag('off');
    const { container } = mount(assigned());
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });

  it('the archive', () => {
    setTableGridFlag('off');
    const { container } = mount(archive());
    expect(container.innerHTML).not.toContain('data-grid-');
    expect(container).toMatchSnapshot();
  });
});

/** The open-in-new-tab buttons and the row menus' triggers of a grid table's rows. */
const openButtons = (scope: ParentNode) =>
  scope.querySelectorAll('[data-grid-body] button[aria-label="Open in new tab"]');
/** Every button in a grid table's rows: each row has its menu's trigger and its open button. */
const rowButtons = (scope: ParentNode) => scope.querySelectorAll('[data-grid-body] button');
const SUMMARY = ARTICLE.summary;

describe('knowledge base tables, the grid (the flag on)', () => {
  it('a level’s items: an article’s summary under its name, the time under the day, the menu and the open action in every row, the page’s scroll area', () => {
    setTableGridFlag('on');
    const { container } = mount(items());

    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['name', 'created']);
    expect(settingsGear(container)).not.toBeNull();
    expect(fixedViewport(container)).not.toBeNull();
    expect(handBuiltStacks(container)).toHaveLength(0);
    expect(metaRow(container)?.textContent).toContain('3');

    const body = gridBodyText(container);
    expect(body).toContain('Onboarding');
    expect(body).toContain('Reset a user password');
    expect(body).toContain(SUMMARY);
    expect(body).toContain('DRAFT');
    // A folder is its name alone; an article's summary is the line under its name; a draft's tag sits beside its name.
    expect(gridColumnLines(container, 'name')).toEqual([
      ['Onboarding', null],
      ['Reset a user password', SUMMARY],
      ['VPN setupDRAFT', null],
    ]);
    expect(gridLineParts(container, 'name', 'tag')).toEqual([null, null, 'DRAFT']);
    // A folder's row has no date; an article's day is over its time.
    expect(gridColumnLines(container, 'created')).toEqual([
      ['', null],
      ['1/12/26', '2:05 PM'],
      ['1/14/26', '4:45 PM'],
    ]);
    // Two action columns: a menu trigger and an open button in each of the three rows.
    expect(openButtons(container)).toHaveLength(3);
    expect(rowButtons(container)).toHaveLength(6);
  });

  it('a search: the folder, then the summary, on the line under the name', () => {
    setTableGridFlag('on');
    const { container } = mount(items({ parentId: null, search: 'password', tagIds: [] }));
    expect(gridBodyText(container)).toContain('Onboarding · Steps for the service desk');
    expect(handBuiltStacks(container)).toHaveLength(0);
    expect(gridColumnLines(container, 'name')).toEqual([
      ['Onboarding', 'Knowledge Base'],
      ['Reset a user password', `Onboarding · ${SUMMARY}`],
      ['VPN setupDRAFT', 'Knowledge Base'],
    ]);
    expect(gridLineParts(container, 'name', 'tag')).toEqual([null, null, 'DRAFT']);
  });

  it('the Assigned Articles tab: the grid at its natural height (a section of a details page)', () => {
    setTableGridFlag('on');
    const { container } = mount(assigned());
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['name', 'created']);
    expect(settingsGear(container)).not.toBeNull();
    expect(fixedViewport(container)).toBeNull();
    expect(handBuiltStacks(container)).toHaveLength(0);
    expect(gridColumnLines(container, 'name')).toEqual([
      ['Onboarding', null],
      ['Reset a user password', SUMMARY],
      ['VPN setupDRAFT', null],
    ]);
    expect(gridLineParts(container, 'name', 'tag')).toEqual([null, null, 'DRAFT']);
    expect(gridColumnLines(container, 'created')).toEqual([
      ['', null],
      ['1/12/26', '2:05 PM'],
      ['1/14/26', '4:45 PM'],
    ]);
    expect(openButtons(container)).toHaveLength(3);
    expect(rowButtons(container)).toHaveLength(6);
  });

  it('the archive: the grid as the page’s scroll area, with its own date column', () => {
    setTableGridFlag('on');
    const { container } = mount(archive());
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['name', 'archived']);
    expect(fixedViewport(container)).not.toBeNull();
    expect(handBuiltStacks(container)).toHaveLength(0);
    expect(gridBodyText(container)).toContain('Old printer guide');
    expect(gridBodyText(container)).toContain('ARCHIVED');
    expect(gridColumnLines(container, 'name')).toEqual([['Old printer guideARCHIVED', SUMMARY]]);
    expect(gridLineParts(container, 'name', 'tag')).toEqual(['ARCHIVED']);
    // When it was archived: its last change, the day over the time.
    expect(gridColumnLines(container, 'archived')).toEqual([['1/13/26', '8:00 AM']]);
    expect(rowButtons(container)).toHaveLength(2);
  });

  it('keeps a column layout per table', () => {
    setTableGridFlag('on');
    saveHiddenColumn('knowledge-base-items', 'created');
    expect(gridColumns(mount(items()).container)).toEqual(['name']);
    expect(gridColumns(mount(assigned()).container)).toEqual(['name', 'created']);
    expect(gridColumns(mount(archive()).container)).toEqual(['name', 'archived']);

    unmountAll();
    window.localStorage.clear();
    saveHiddenColumn('assigned-articles', 'created');
    saveHiddenColumn('knowledge-base-archive', 'archived');
    expect(gridColumns(mount(assigned()).container)).toEqual(['name']);
    expect(gridColumns(mount(archive()).container)).toEqual(['name']);
    expect(gridColumns(mount(items()).container)).toEqual(['name', 'created']);
  });

  it('names no column while the rows are read', () => {
    setTableGridFlag('on');
    const { container } = mount(<LoadingScope>{items()}</LoadingScope>);
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual([]);
    expect(loadingHeaderCells(container).length).toBeGreaterThan(0);
  });

  it.each([
    ['a level’s items', items, 'Reset a user password'],
    ['the Assigned Articles tab', assigned, 'Reset a user password'],
    ['the archive', archive, 'Old printer guide'],
  ])('%s: loading rows while the flag is read, then the grid, never card rows first', (_name, table, row) => {
    setTableGridFlag('loading');
    const { container } = mount(table());
    expect(gridRoot(container)).toBeNull();
    expect(container.textContent).not.toContain(row);

    act(() => setTableGridFlag('on'));
    expect(gridRoot(container)).not.toBeNull();
    expect(gridBodyText(container)).toContain(row);
  });
});

describe('knowledge base tables, without Manage on the knowledge base (RBAC, CU-17tkuw6b73x)', () => {
  /** Opens the first row's ⋯ menu the way a keyboard does, and returns its rows. */
  function firstRowMenu(container: HTMLElement): Element[] {
    const trigger = container.querySelector<HTMLButtonElement>('[data-grid-body] button[aria-haspopup="menu"]');
    act(() => {
      trigger?.focus();
      trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    return [...document.querySelectorAll('[role="menuitem"]')];
  }

  it.each([
    ['a level’s items', items, ['Rename', 'Move folder', 'Delete']],
    ['the Assigned Articles tab', assigned, ['Unassign']],
    ['the archive', archive, ['Unarchive']],
  ])('%s: every row of the row menu is disabled with the reason', (_name, table, labels) => {
    manage.met = false;
    setTableGridFlag('on');
    const rows = firstRowMenu(mount(table()).container);
    expect(rows).toHaveLength(labels.length);
    rows.forEach((row, index) => {
      expect(row.textContent).toBe(`${labels[index]}Needs Manage on Knowledge base`);
      expect(row.getAttribute('aria-disabled')).toBe('true');
    });
  });
});
