'use client';

import {
  Autocomplete,
  LoadingWhen,
  PageError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TabSelector,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  useApiParams,
  useCursorPager,
  useDebounce,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useState } from 'react';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { type MingoMemoryTab, TAB_IDS } from '@/lib/routes';
import type { MemoryScopeKind } from '../api/memory-api';
import { MEMORY_PAGE_SIZE, useMemoryEntries } from '../hooks/use-memory-entries';
import { PICKABLE_SCOPES, scopeLabel } from '../utils/memory-presentation';
import { LoadedRulesBanner } from './loaded-rules-banner';
import { MemoryFactModal } from './memory-fact-modal';
import { MemoryTable } from './memory-table';

const TAB_ITEMS: { id: MingoMemoryTab; label: string }[] = [
  { id: 'rules', label: 'Rules' },
  { id: 'notes', label: 'Notes' },
  { id: 'forgotten', label: 'Forgotten' },
];

const ALL_LAYERS = 'all';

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
} as const;

function knownTab(value: string): MingoMemoryTab {
  return TAB_IDS.mingoMemory.find(tab => tab === value) ?? 'rules';
}

function knownLayer(value: string): MemoryScopeKind | null {
  return PICKABLE_SCOPES.find(scope => scope === value) ?? null;
}

function CandidateFilter({ selected, onChange }: { selected: boolean; onChange: (value: string) => void }) {
  return (
    <Select value={selected ? 'only' : 'all'} onValueChange={value => onChange(value === 'only' ? 'only' : '')}>
      <SelectTrigger className="w-40 shrink-0 bg-ods-card" aria-label="Rule candidates">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All notes</SelectItem>
        <SelectItem value="only">Candidate rules</SelectItem>
      </SelectContent>
    </Select>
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
   * The frame around the panel (the page's layout, or a tab's header above it), given the open tab, Add Rule (offered
   * on the Rules tab only) and the panel itself.
   */
  frame: (props: { tab: MingoMemoryTab; addRule: (() => void) | null; content: ReactNode }) => ReactNode;
}

/**
 * The list of Mingo Memory (brief 5.1 and 5.6): Rules · Notes · Forgotten, what is loaded into every chat, the search
 * and the filters, the table and the dialogs its rows open. Its state lives in the URL, under `prefix` when given.
 */
export function MemoryPanel({ organization, prefix, storageKey, loading = false, frame }: MemoryPanelProps) {
  const { params, setParam, setParams } = useApiParams(SCHEMA, {
    prefix,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const tab = knownTab(params.tab);
  const pager = useCursorPager({
    prefix,
    pageSize: MEMORY_PAGE_SIZE,
    ...PAGED_LISTS.mingoMemory,
    resetOn: JSON.stringify(params),
  });
  const { search, setSearch } = useSearchParam(params.search, value => setParam('search', value), 300);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // Add Rule: open, and which opening it is. A new opening is a new dialog (a new `requestId`); closing keeps it mounted
  // so it animates out.
  const [adding, setAdding] = useState<{ open: boolean; key: number } | null>(null);

  // A customer's page lists that customer's facts: the layer and the customer are fixed.
  const scoped = !!organization;
  const layer = scoped ? 'CUSTOMER' : knownLayer(params.layer);
  const organizationId = organization?.id ?? (params.customer || null);

  const list = useMemoryEntries({
    tab,
    search: params.search,
    scope: layer,
    organizationId,
    candidatesOnly: params.candidates === 'only',
    pager,
    prefix,
    enabled: !loading,
  });

  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedCustomerSearch = useDebounce(customerSearch, 300);
  const { options: customerOptions, isLoading: customersLoading } = useOrganizationOptions(
    debouncedCustomerSearch,
    !scoped && !loading,
  );

  const entries = list.data?.entries ?? [];
  const isFiltered =
    !!params.search ||
    (tab === 'notes' && params.candidates === 'only') ||
    (!scoped && (layer !== null || !!params.customer));

  const content = (
    <LoadingWhen loading={loading}>
      <div className="flex flex-col gap-[var(--spacing-system-l)]">
        <LoadedRulesBanner organization={organization} enabled={!loading} />

        <TabSelector
          value={tab}
          onValueChange={value => setParam('tab', knownTab(value))}
          items={TAB_ITEMS}
          label="What Mingo keeps"
        />

        <TableLayoutScope fill={!scoped}>
          <div className="flex flex-col" style={containerStyle}>
            <SearchToolbar
              toolbarRef={toolbarRef}
              placeholder={SEARCH_PLACEHOLDERS[tab]}
              value={search}
              onChange={setSearch}
              actions={
                <>
                  {tab === 'notes' && (
                    <CandidateFilter
                      selected={params.candidates === 'only'}
                      onChange={value => setParam('candidates', value)}
                    />
                  )}
                  {!scoped && (
                    <>
                      <Select
                        value={layer ?? ALL_LAYERS}
                        onValueChange={value => setParam('layer', knownLayer(value) ?? ALL_LAYERS)}
                      >
                        <SelectTrigger className="w-44 shrink-0 bg-ods-card" aria-label="Layer">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={ALL_LAYERS}>All layers</SelectItem>
                          {PICKABLE_SCOPES.map(scope => (
                            <SelectItem key={scope} value={scope}>
                              {scopeLabel(scope)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Autocomplete
                        options={customerOptions}
                        value={params.customer || null}
                        onChange={value =>
                          // A customer narrows the list to the facts that name it: the layer follows.
                          setParams({ customer: value ?? '', ...(value ? { layer: 'CUSTOMER' } : {}) })
                        }
                        onInputChange={setCustomerSearch}
                        disableClientFilter
                        loading={customersLoading}
                        placeholder="Every customer"
                        className="hidden w-60 shrink-0 content-md:block"
                      />
                    </>
                  )}
                </>
              }
            />
            {list.error && entries.length === 0 ? (
              <PageError message={list.error.message} onRetry={() => void list.refetch()} />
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

        <p className="text-ods-text-secondary text-h6">
          {FOOTERS[tab]}
          {scoped
            ? ' Nothing here is recalled in a chat about another customer. Private facts technicians keep about this customer are theirs and are not shown.'
            : ''}
        </p>
      </div>
    </LoadingWhen>
  );

  return (
    <>
      {frame({
        tab,
        addRule:
          tab === 'rules' && !loading
            ? () => setAdding(current => ({ open: true, key: (current?.key ?? 0) + 1 }))
            : null,
        content,
      })}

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
