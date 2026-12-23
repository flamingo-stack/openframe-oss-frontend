'use client';

import { LoadingWhen, PageError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useState } from 'react';
import { scrollListToTop } from '@/app/components/shared/scroll-list-to-top';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { clipText } from '@/lib/clip-text';
import { PAGED_LISTS } from '@/lib/paged-lists';
import type { MingoMemoryTab } from '@/lib/routes';
import { MEMORY_PAGE_SIZE, useMemoryEntries } from '../hooks/use-memory-entries';
import { ALL_LAYERS, knownLayer, knownTab } from '../utils/memory-params';
import { MEMORY_SEARCH_MAX_LENGTH, memoryListErrorMessage } from '../utils/memory-presentation';
import { LoadedRulesBanner } from './loaded-rules-banner';
import { MemoryCandidateFilter } from './memory-candidate-filter';
import { MemoryFactModal } from './memory-fact-modal';
import { MemoryFilters } from './memory-filters';
import { MemoryHistoryDialog } from './memory-history-dialog';
import { MemoryListSwitch } from './memory-list-switch';
import { MemoryTable } from './memory-table';

const SEARCH_PLACEHOLDERS: Record<MingoMemoryTab, string> = {
  rules: 'Search rules',
  notes: 'Search notes',
  forgotten: 'Search forgotten facts',
};

const FOOTERS: Record<MingoMemoryTab, string> = {
  rules:
    'People save rules, in a chat or here; Mingo never writes one on its own. Rules are kept until someone forgets them.',
  notes:
    'Mingo writes notes from chats. Notes are shared when the customer is known, or personal otherwise. Mingo recalls them for 90 days after the last edit.',
  forgotten:
    'Forgotten facts stay in the history as true until the day they were forgotten, and Mingo does not learn them again from older chats.',
};

const SCHEMA = {
  tab: { type: 'string', default: 'rules' },
  search: { type: 'string', default: '' },
  layer: { type: 'string', default: ALL_LAYERS },
  candidates: { type: 'string', default: '' },
  customer: { type: 'string', default: '' },
  /** One fact's history over the list (`routes.mingo.memory({ entry })`). */
  entry: { type: 'string', default: '' },
} as const;

/** What the open list keeps and for how long, under the table; on a customer's page, whose facts it leaves out. */
function MemoryFooter({ tab, scoped }: { tab: MingoMemoryTab; scoped: boolean }) {
  return (
    <p className="text-ods-text-secondary text-h6">
      {FOOTERS[tab]}
      {scoped
        ? ' Nothing here is recalled in a chat about another customer. Private facts technicians keep about this customer are theirs and are not shown.'
        : ''}
    </p>
  );
}

interface MemoryPanelProps {
  /**
   * The customer whose memory this is (the customer page's tab): the list shows that customer's facts only, and Add Rule
   * starts with it. Absent on Mingo › Memory, which lists everything the viewer may see.
   */
  organization?: { id: string; name: string | null };
  /** The URL prefix of the list's params on a page that has its own (`memoryTab`, `memorySearch`, …). */
  prefix?: string;
  /** The grid's saved-layout key. */
  storageKey: string;
  /** The flag is still being read: the panel is drawn in its loading scope and reads nothing. */
  loading?: boolean;
  /**
   * The frame around the panel (the page's layout, or a tab's header above it), given Add Rule (`null` while the flag is
   * read: drawn disabled) and the panel itself. Add Rule stands in the header on every list: a button that came and
   * went with the list changed the header's height and moved everything under it.
   */
  frame: (props: { addRule: (() => void) | null; content: ReactNode }) => ReactNode;
}

/**
 * The list of Mingo Memory (brief 5.1 and 5.6): Rules · Notes · Forgotten, what is loaded into every chat, the search
 * and the filters, the table and the dialogs its rows open. Its state lives in the URL, under `prefix` when given.
 * The page scrolls, not the table (`TableLayoutScope` without `fill`): the title and the banner scroll away and the rows
 * get the window, with the switch, the search and the column header pinned over them (as a device's Vulnerabilities).
 * So another list, search or filter takes the page back to the top (`change`): the page would keep its place.
 */
export function MemoryPanel({ organization, prefix, storageKey, loading = false, frame }: MemoryPanelProps) {
  const { params, pendingParams, setParam, setParams } = useApiParams(SCHEMA, {
    prefix,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const change = (updates: Parameters<typeof setParams>[0]) => {
    setParams(updates);
    scrollListToTop(null);
  };
  const tab = knownTab(params.tab);
  const urlSearch = clipText(params.search, MEMORY_SEARCH_MAX_LENGTH);
  const pager = useCursorPager({
    prefix,
    pageSize: MEMORY_PAGE_SIZE,
    ...PAGED_LISTS.mingoMemory,
    // The list's own params: a fact's history opened over it keeps the page.
    resetOn: JSON.stringify({ ...params, search: urlSearch, entry: undefined }),
  });
  const { search, setSearch } = useSearchParam(urlSearch, value => change({ search: value }), 300);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // A new opening of Add Rule is a new dialog (a new `requestId`); closing keeps it mounted so it animates out.
  const [adding, setAdding] = useState<{ open: boolean; key: number } | null>(null);

  // A customer's page lists that customer's facts: the layer and the customer are fixed.
  const scoped = !!organization;
  const layer = scoped ? 'CUSTOMER' : knownLayer(params.layer);
  const organizationId = organization?.id ?? (params.customer || null);

  const list = useMemoryEntries({
    tab,
    search: urlSearch,
    scope: layer,
    organizationId,
    candidatesOnly: params.candidates === 'only',
    pager,
    prefix,
    enabled: !loading,
  });

  const entries = list.data?.entries ?? [];
  const isFiltered =
    !!urlSearch ||
    (tab === 'notes' && params.candidates === 'only') ||
    (!scoped && (layer !== null || !!params.customer));

  const listSwitch = (className: string) => (
    <MemoryListSwitch
      value={knownTab(pendingParams.tab)}
      onChange={value => change({ tab: value })}
      className={className}
    />
  );

  const filters = (narrow: boolean) => (
    <MemoryFilters narrow={narrow} layer={layer} customer={params.customer} onChange={change} enabled={!loading} />
  );

  const candidates = (narrow: boolean) => (
    <MemoryCandidateFilter
      narrow={narrow}
      selected={params.candidates === 'only'}
      onChange={value => change({ candidates: value })}
    />
  );

  const content = (
    <LoadingWhen loading={loading}>
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        <LoadedRulesBanner organization={organization} enabled={!loading} />

        {/* Narrow content: a row of its own, that scrolls away; else it stands before the search (`leading`). */}
        {listSwitch('content-md:hidden')}

        <TableLayoutScope>
          <div className="flex flex-col" style={containerStyle}>
            <SearchToolbar
              toolbarRef={toolbarRef}
              placeholder={SEARCH_PLACEHOLDERS[tab]}
              value={search}
              maxLength={MEMORY_SEARCH_MAX_LENGTH}
              onChange={setSearch}
              leading={listSwitch('hidden shrink-0 content-md:flex')}
              actions={
                <>
                  {tab === 'notes' && <div className="hidden content-md:flex">{candidates(false)}</div>}
                  {!scoped && (
                    <div className="hidden gap-[var(--spacing-system-m)] content-md:flex">{filters(false)}</div>
                  )}
                </>
              }
            />
            {/* Narrow content: the filters under the search (the search keeps its width): the candidates on a row of
                their own, then the layer and the customer, each half the width. */}
            {tab === 'notes' && (
              <div
                className={cn(
                  'flex content-md:hidden',
                  scoped ? 'pb-[var(--spacing-system-m)]' : 'pb-[var(--spacing-system-xsf)]',
                )}
              >
                {candidates(true)}
              </div>
            )}
            {!scoped && (
              <div className="flex gap-[var(--spacing-system-xsf)] pb-[var(--spacing-system-m)] content-md:hidden">
                {filters(true)}
              </div>
            )}
            {list.error && entries.length === 0 ? (
              <PageError message={memoryListErrorMessage(list.error)} onRetry={() => void list.refetch()} />
            ) : (
              <LoadingWhen loading={loading || list.isLoading}>
                <MemoryTable
                  tab={tab}
                  rows={entries}
                  totalCount={list.data?.filteredCount ?? 0}
                  isFiltered={isFiltered}
                  isPending={list.isPending}
                  stickyHeaderOffset={stickyHeaderOffset}
                  pager={list.pager}
                  refresh={list.refresh}
                  storageKey={storageKey}
                />
              </LoadingWhen>
            )}
          </div>
        </TableLayoutScope>

        <MemoryFooter tab={tab} scoped={scoped} />
      </div>
    </LoadingWhen>
  );

  return (
    <>
      {frame({
        addRule: loading ? null : () => setAdding(current => ({ open: true, key: (current?.key ?? 0) + 1 })),
        content,
      })}

      {params.entry ? (
        <MemoryHistoryDialog entryId={params.entry} isOpen onClose={() => setParam('entry', '')} />
      ) : null}

      {adding ? (
        <MemoryFactModal
          key={adding.key}
          mode="add"
          defaultOrganization={organization}
          isOpen={adding.open}
          onClose={() => setAdding(current => current && { ...current, open: false })}
        />
      ) : null}
    </>
  );
}
