/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  AgentMark,
  LoadingSuspense,
  MediaSkeleton,
  OSTypeBadgeGroup,
  TextLineSkeleton,
} from '@flamingo-stack/openframe-frontend-core/components';
import {
  OpenInNewTabCell,
  RowActionsCell,
  SCRIPT_COLUMNS,
  ScriptNameCell,
  ScriptNameGridCell,
  ScriptShellBadge,
  ScriptShellGridCell,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  ArrowRightUpIcon,
  BoxArchiveIcon,
  BracketCurlyIcon,
  Filter02Icon,
  PenEditIcon,
  PlayIcon,
  PlusCircleIcon,
  TerminalIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  DataTable,
  ActionsMenuDropdown,
  type ActionsMenuGroup,
  Button,
  type ColumnDef,
  FilterModal,
  LoadingWhen,
  PageLayout,
  type Row,
  SquareAvatar,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
  useToast,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { fetchQuery, graphql, readInlineData, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { RecordSourceSelectorProxy } from 'relay-runtime';
import type { scriptFiltersRefreshRelayQuery as ScriptFiltersRefreshQueryType } from '@/__generated__/scriptFiltersRefreshRelayQuery.graphql';
import type {
  ScriptFilterInput,
  scriptsTableQuery as ScriptsTableQueryType,
} from '@/__generated__/scriptsTableQuery.graphql';
import type { scriptTagsRelayFilterQuery as ScriptTagsFilterQueryType } from '@/__generated__/scriptTagsRelayFilterQuery.graphql';
import type { userSummaryFields_user$key } from '@/__generated__/userSummaryFields_user.graphql';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { useMingoCreatedEpoch } from '@/app/(app)/mingo/stores/mingo-created-entities-store';
import { employeeDetailHref } from '@/app/(app)/settings/employees/routes';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { EmptyState, onboardingGuideButton, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { DeletedUserAvatar, isDeletedUserStatus } from '@/app/components/shared/deleted-user';
import { LiveTable } from '@/app/components/shared/live-table';
import { renderRowMenuPending } from '@/app/components/shared/row-menu-pending';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { ValueText } from '@/app/components/shared/value-text';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { type TableLayout, tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { ScriptStatus } from '@/generated/schema-enums';
import { scriptFiltersRefreshRelayQuery } from '@/graphql/scripts/script-filters-refresh-relay';
import { scriptTagsRelayFilterQuery } from '@/graphql/scripts/script-tags-relay';
import { userSummaryFieldsFragment } from '@/graphql/users/user-summary-fields';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { getFullImageUrl } from '@/lib/image-url';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { decodeGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { UnarchiveButton } from '../../shared/components/unarchive-button';
import { initiatorInitials, initiatorName } from '../../shared/utils/execution-helpers';
import {
  type FacetOption,
  facetFilter,
  facetToMappedOptions,
  facetToSortedOptions,
  readFacet,
} from '../../shared/utils/facet-options';
import { SCRIPTS_TABLE_SETTINGS, scriptsLiveColumnMeta, scriptsLiveColumnSize } from '../../shared/utils/grid-columns';
import { platformsToEnums, platformsToIds, shellToEnum, shellToId } from '../../shared/utils/script-mappers';
import { useScriptArchive } from '../hooks/use-script-archive';
import { ArchiveScriptModal } from './archive-script-modal';
import { RestoreScriptModal } from './restore-script-modal';
import { ScriptsTagFilter } from './scripts-tag-filter';

const PAGE_SIZE = 20;
const UNARCHIVE_LABEL = 'Unarchive Script';

/**
 * One page of scripts per request, its cursor in the URL (`cursor`; no `@connection`: a cursor from a link must read
 * exactly its page). The list pages back on the server (`last` / `before` return the page before the cursor), so the
 * query takes all four page arguments; the pager sets the pair it uses and leaves the other null.
 *
 * `scriptFilters` (the filter facets) rides the same operation, so each filter interaction is a single round-trip and
 * the dropdown options update with the rows; a page move asks for them again with the same scope (the same answer).
 * The backend excludes each facet's own group when narrowing, so a group's options never vanish while the user
 * multi-selects within it. Option `value`s match the `ScriptFilterInput` fields (shells/platforms = enum, authors =
 * user id).
 */
const scriptsTableQuery = graphql`
  query scriptsTableQuery(
    $filter: ScriptFilterInput
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    scripts(filter: $filter, search: $search, first: $first, after: $after, last: $last, before: $before) {
      filteredCount
      edges {
        node {
          id
          name
          description
          shell
          supportedPlatforms
          defaultTimeoutSeconds
          author {
            id
            ...userSummaryFields_user
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    scriptFilters(filter: $filter) {
      shells {
        ...facetOptions_entry
      }
      platforms {
        ...facetOptions_entry
      }
      authors {
        ...facetOptions_entry
      }
    }
  }
`;

/**
 * TanStack's column-filter state as `useDataTable` hands it back. Declared
 * structurally rather than imported: @tanstack/react-table is the core library's
 * dependency, not this app's, so importing it here would be an undeclared one.
 */
type ColumnFilterState = { id: string; value: unknown }[];

interface UiScriptEntry {
  id: string;
  name: string;
  description: string;
  shellType: string;
  supportedPlatforms: string[];
  timeout: number;
  authorId: string;
  authorName: string;
  authorInitials: string;
  authorImage?: string;
  /** Author account is DELETED / SELF_DELETED — from `User.status` on the payload. */
  authorDeleted: boolean;
  hasAuthor: boolean;
}

/** The shell icon's size in the table. */
const SHELL_ICON_CLASS = 'h-4 w-4 content-md:h-6 content-md:w-6';

/** The shell's icon and name; an icon box and a bar while the row is read. */
function ScriptShellCell({ shellType }: { shellType: string }) {
  if (useLoadingScope()) {
    return (
      <span className="flex items-center gap-2">
        <MediaSkeleton.Icon className={SHELL_ICON_CLASS} />
        <TextLineSkeleton type="h4" as="span" className="w-24" />
      </span>
    );
  }
  return <ScriptShellBadge value={shellType} iconClassName={SHELL_ICON_CLASS} />;
}

/**
 * "Added by" = Script.author. The author id is a User global id; decode it to the raw id the REST-backed employee
 * page expects. The whole cell opens that user's page in a new tab (accent + underline). `data-no-row-click` stops the
 * row's own navigation (to the script) so only the user page opens. While the row is read the avatar and the name draw
 * their loading form (most scripts have an author).
 */
function ScriptAuthorCell({ script }: { script: UiScriptEntry }) {
  if (useLoadingScope()) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SquareAvatar variant="round" size="sm" />
        <div className="min-w-0 flex-1">
          <TruncateText>{''}</TruncateText>
        </div>
      </div>
    );
  }
  if (!script.hasAuthor) {
    return (
      <div className="flex min-w-0 flex-1 items-center">
        <ValueText value={null} />
      </div>
    );
  }
  const rawAuthorId = script.authorId ? (decodeGlobalId(script.authorId)?.rawId ?? script.authorId) : '';
  const href = rawAuthorId ? employeeDetailHref(rawAuthorId) : null;
  const isDeleted = script.authorDeleted;
  const avatar = isDeleted ? (
    <DeletedUserAvatar size="sm" />
  ) : (
    <SquareAvatar
      variant="round"
      size="sm"
      src={script.authorImage}
      fallback={script.authorInitials}
      alt={script.authorName}
      initialsClassName="text-ods-text-secondary"
    />
  );
  if (!href) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {avatar}
        {/* min-w-0 flex-1 wrapper so the FloatingTooltip's block div can shrink and the name ellipsizes. */}
        <div className="min-w-0 flex-1">
          <TruncateText className={isDeleted ? 'text-ods-error' : undefined}>{script.authorName}</TruncateText>
        </div>
      </div>
    );
  }
  return (
    <div data-no-row-click className="pointer-events-auto flex min-w-0 flex-1">
      <Button
        variant="link"
        size="compact"
        noPaddingX
        fullWidth
        onClick={openInNewTab(href)}
        className="h-auto min-w-0 justify-start gap-2 text-left"
      >
        {avatar}
        {/* min-w-0 flex-1 wrapper so the FloatingTooltip's block div can shrink and the name ellipsizes. */}
        <div className="min-w-0 flex-1">
          <TruncateText className={cn('underline', isDeleted ? 'text-ods-error' : 'text-ods-accent')}>
            {script.authorName}
          </TruncateText>
        </div>
      </Button>
    </div>
  );
}

/** The filter options each filterable column offers (the facets of the current answer). */
interface ScriptColumnOptions {
  shell: FacetOption[];
  platform: FacetOption[];
  author: FacetOption[];
}

/**
 * The table's columns: the loaded table and its loading state draw the same ones. With no `options` (loading) the
 * funnels are pending.
 */
function scriptColumns({
  options,
  renderRowActions,
}: {
  options: ScriptColumnOptions | null;
  renderRowActions: (script: UiScriptEntry) => ReactNode;
}): ColumnDef<UiScriptEntry>[] {
  return [
    {
      accessorKey: 'name',
      header: SCRIPT_COLUMNS.name.header,
      cell: ({ row }: { row: Row<UiScriptEntry> }) => (
        <ScriptNameCell name={row.original.name} description={row.original.description} />
      ),
      enableSorting: false,
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.name),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.name, {
        gridCell: ({ row }: { row: Row<UiScriptEntry> }) => (
          <ScriptNameGridCell name={row.original.name} description={row.original.description} />
        ),
      }),
    },
    {
      accessorKey: 'shellType',
      header: SCRIPT_COLUMNS.shellType.header,
      cell: ({ row }: { row: Row<UiScriptEntry> }) => <ScriptShellCell shellType={row.original.shellType} />,
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.shellType),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.shellType, {
        filter: facetFilter(options?.shell),
        gridCell: ({ row }: { row: Row<UiScriptEntry> }) => <ScriptShellGridCell value={row.original.shellType} />,
      }),
    },
    {
      accessorKey: 'supportedPlatforms',
      header: SCRIPT_COLUMNS.supportedPlatforms.header,
      cell: ({ row }: { row: Row<UiScriptEntry> }) => (
        <OSTypeBadgeGroup osTypes={row.original.supportedPlatforms} iconSize="w-4 h-4 content-md:w-6 content-md:h-6" />
      ),
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.supportedPlatforms),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.supportedPlatforms, {
        filter: facetFilter(options?.platform),
        gridCell: ({ row }: { row: Row<UiScriptEntry> }) => (
          <OSTypeBadgeGroup osTypes={row.original.supportedPlatforms} iconSize="w-5 h-5" className="flex-nowrap" />
        ),
      }),
    },
    {
      // "Added by" = Script.author. Server filter via `authorIds`; the dropdown
      // options come from `scriptFilters.authors` (see authorOptions). accessorKey
      // is `authorId` so the option values (ids) match the server filter.
      accessorKey: 'authorId',
      header: SCRIPT_COLUMNS.authorId.header,
      cell: ({ row }: { row: Row<UiScriptEntry> }) => <ScriptAuthorCell script={row.original} />,
      enableSorting: false,
      filterFn: multiSelectFilterFn,
      // Rightmost filterable column: anchor the dropdown to the right edge so it
      // never flips placement (start↔end) on open/close — that flip makes the
      // panel jump sideways as it animates out.
      // One line already (the avatar and the linked name): the grid draws the same cell, clipped to its line.
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.authorId),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.authorId, {
        cellClassName: 'self-stretch',
        filter: { ...facetFilter(options?.author), placement: 'bottom-end' },
      }),
    },
    {
      id: 'actions',
      cell: ({ row }: { row: Row<UiScriptEntry> }) => <RowActionsCell>{renderRowActions(row.original)}</RowActionsCell>,
      enableSorting: false,
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.actions),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.actions),
    },
    {
      id: 'open',
      cell: ({ row }: { row: Row<UiScriptEntry> }) => (
        <OpenInNewTabCell href={routes.scripts.details(row.original.id)} />
      ),
      enableSorting: false,
      ...scriptsLiveColumnSize(SCRIPT_COLUMNS.open),
      meta: scriptsLiveColumnMeta(SCRIPT_COLUMNS.open, {
        gridCell: ({ row }: { row: Row<UiScriptEntry> }) => (
          <OpenInNewTabCell href={routes.scripts.details(row.original.id)} grid />
        ),
      }),
    },
  ];
}

// ----------------------------------------------------------------
// Inner content — Relay hooks, must live inside Suspense
// ----------------------------------------------------------------

interface ScriptsTableContentProps {
  backendFilters: ScriptFilterInput;
  debouncedSearch: string;
  tableFilters: Record<string, string[]>;
  /** Whether any tag filter is active (kept out of `tableFilters` so it doesn't become a phantom column filter). */
  hasTagFilter: boolean;
  /**
   * True while the deferred query variables lag the live filter/search/page state
   * (a refetch is in flight and the rows on screen are the previous result) —
   * guards the empty state so it never flashes on stale data, and holds the pager.
   */
  isPending: boolean;
  onFilterChange: (filters: Record<string, string[]>) => void;
  onEmptyChange: (isEmpty: boolean) => void;
  mobileFilterOpen: boolean;
  onMobileFilterClose: () => void;
  archived: boolean;
  /** The table's layout, from the app's one table flag: read once by the page and handed to every form of the list. */
  tableLayout: TableLayout;
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred — the page variables to spread into the query (lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
}

function ScriptsTableContent({
  backendFilters,
  debouncedSearch,
  tableFilters,
  hasTagFilter,
  isPending,
  onFilterChange,
  onEmptyChange,
  mobileFilterOpen,
  onMobileFilterClose,
  archived,
  tableLayout,
  pager,
  pageVariables,
}: ScriptsTableContentProps) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();

  const { setArchived, isArchiving, isUnarchiving } = useScriptArchive();
  // RBAC: running needs Manage on Script runs; editing, archiving and unarchiving need Manage on Script library.
  const runRequires = usePermissionRequirement('SCRIPT_RUNS_MANAGE');
  const libraryRequires = usePermissionRequirement('SCRIPT_LIBRARY_MANAGE');

  // Script whose archive/restore is awaiting confirmation in the modal (null = closed).
  const [confirmTarget, setConfirmTarget] = useState<UiScriptEntry | null>(null);

  // One page per request, its cursor in the URL; the list pages back on the server. The filter facets
  // (`scriptFilters`) ride the same operation — see the query docstring.
  const retryKey = useRetryKey();
  // Mingo can add a row from the chat; its create refetches the list.
  const mingoCreated = useMingoCreatedEpoch('script');
  // An archive or unarchive (here or on the script's page) marks the list changed: the page is read again.
  const changed = useListRefreshEpoch('scripts');
  const variables = { filter: backendFilters, search: debouncedSearch || null, ...pageVariables };
  const queryData = useLazyLoadQuery<ScriptsTableQueryType>(scriptsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${mingoCreated}:${changed}`,
  });
  const refetch = useRefetchPage<ScriptsTableQueryType>(scriptsTableQuery, variables);
  const { edges, pageInfo, filteredCount } = queryData.scripts;
  // A top-level page: its auto-refresh interval has no prefix, as its other params.
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, refetch, isPending });

  const transformedScripts: UiScriptEntry[] = useMemo(
    () =>
      edges.map(({ node }) => {
        // The shared user selection; its first and last name feed the initials, which `toUserSummary` joins.
        const author = node.author
          ? readInlineData<userSummaryFields_user$key>(userSummaryFieldsFragment, node.author)
          : null;
        return {
          id: node.id,
          name: node.name,
          description: node.description ?? '',
          shellType: shellToId(node.shell),
          supportedPlatforms: platformsToIds(node.supportedPlatforms),
          timeout: node.defaultTimeoutSeconds ?? 300,
          authorId: node.author?.id ?? '',
          authorName: initiatorName(author),
          authorInitials: initiatorInitials(author),
          authorImage: getFullImageUrl(author?.image?.imageUrl, author?.image?.hash),
          authorDeleted: isDeletedUserStatus(author?.status),
          hasAuthor: author !== null,
        };
      }),
    [edges],
  );

  // Filter options — all server-driven (the complete set for this scope), so
  // values a paginated list couldn't enumerate still appear. Shell/platform
  // option `value`s are mapped from the backend enum to the UI id the table's
  // column filter + `backendFilters` already use; author `value` is the user id.
  const shellOptions = useMemo(
    () => facetToMappedOptions(readFacet(queryData.scriptFilters?.shells), shellToId),
    [queryData.scriptFilters?.shells],
  );

  const platformOptions = useMemo(
    () => facetToMappedOptions(readFacet(queryData.scriptFilters?.platforms), value => platformsToIds([value])[0]),
    [queryData.scriptFilters?.platforms],
  );

  const authorOptions = useMemo(
    () => facetToSortedOptions(readFacet(queryData.scriptFilters?.authors)),
    [queryData.scriptFilters?.authors],
  );

  const renderRowActions = useCallback(
    (script: UiScriptEntry) => {
      const runHref = routes.scripts.run(script.id);
      const editHref = routes.scripts.edit(script.id);
      const newTabIcon = <ArrowRightUpIcon className="h-5 w-5 text-ods-text-secondary" />;
      const mutating = isArchiving || isUnarchiving;

      // Run and Edit belong to scripts that are live.
      if (archived) {
        return (
          <RequirementTooltip requires={libraryRequires}>
            <UnarchiveButton
              label={UNARCHIVE_LABEL}
              onClick={() => setConfirmTarget(script)}
              disabled={mutating || isUnmet(libraryRequires)}
            />
          </RequirementTooltip>
        );
      }

      // Opens the confirmation modal only; the mutation runs on confirm (see
      // `handleConfirmArchive`).
      const archiveAction = {
        id: 'archive-script',
        label: 'Archive Script',
        icon: <BoxArchiveIcon className="h-6 w-6 text-ods-text-secondary" />,
        disabled: mutating,
        requires: libraryRequires,
        onClick: () => setConfirmTarget(script),
      };

      const groups: ActionsMenuGroup[] = [
        {
          items: [
            {
              id: 'run-script',
              label: 'Run Script',
              icon: <TerminalIcon className="h-6 w-6 text-ods-text-secondary" />,
              href: runHref,
              requires: runRequires,
              iconAction: {
                icon: newTabIcon,
                'aria-label': 'Open Run Script in new tab',
                href: runHref,
                openInNewTab: true,
              },
            },
            {
              id: 'edit-script',
              label: 'Edit Script',
              icon: <PenEditIcon className="h-6 w-6 text-ods-text-secondary" />,
              href: editHref,
              requires: libraryRequires,
              iconAction: {
                icon: newTabIcon,
                'aria-label': 'Open Edit Script in new tab',
                href: editHref,
                openInNewTab: true,
              },
            },
            archiveAction,
          ],
        },
      ];

      return <ActionsMenuDropdown groups={groups} />;
    },
    [archived, isArchiving, isUnarchiving, runRequires, libraryRequires],
  );

  // Archiving/unarchiving changes the list's MEMBERSHIP, so the derived filter
  // metadata goes stale: the shell/platform/author facets and the tag-filter
  // chips may still offer values whose last script just left this scope.
  // Re-fetch both imperatively into the store (`fetchQuery(...).subscribe({})` —
  // every mounted subscriber re-renders). `backendFilters` is the exact
  // variables value of the mounted list query, so the facet payload lands in the
  // same store records its dropdowns read from.
  const refreshFilterMeta = useCallback(() => {
    fetchQuery<ScriptFiltersRefreshQueryType>(
      environment,
      scriptFiltersRefreshRelayQuery,
      { filter: backendFilters },
      { fetchPolicy: 'network-only' },
    ).subscribe({});
    fetchQuery<ScriptTagsFilterQueryType>(
      environment,
      scriptTagsRelayFilterQuery,
      { archived: archived ? true : null },
      { fetchPolicy: 'network-only' },
    ).subscribe({});
  }, [environment, backendFilters, archived]);

  // Runs the archive/unarchive for the script the confirm modal targets. On success
  // the hook marks the list changed, so this page is read again from the server.
  // The `updater` invalidates the record, so every other cache still holding it
  // (other filter/search variants, the Mingo and Run Script pickers, which keep
  // their own connection) is marked stale and refetches on its next read —
  // independent of fetch policy (works even under `store-or-network`). Modal closes
  // once the mutation settles (parent owns `open`, so pending state stays visible).
  const handleConfirmArchive = useCallback(() => {
    if (!confirmTarget) return;
    const { id, name } = confirmTarget;
    const updater = (store: RecordSourceSelectorProxy) => store.get(id)?.invalidateRecord();
    setArchived(id, !archived, {
      updater,
      onCompleted: () => {
        toast(
          archived
            ? { title: 'Script unarchived', description: `"${name}" was moved back to Scripts.`, variant: 'success' }
            : {
                title: 'Script archived',
                description: `"${name}" was moved to Archived Scripts.`,
                variant: 'success',
              },
        );
        setConfirmTarget(null);
        refreshFilterMeta();
      },
      onError: error => {
        toast({
          title: 'Error',
          description: getRelayErrorMessage(error, `Failed to ${archived ? 'unarchive' : 'archive'} script`),
          variant: 'destructive',
        });
        setConfirmTarget(null);
      },
    });
  }, [confirmTarget, archived, setArchived, toast, refreshFilterMeta]);

  const columns = useMemo<ColumnDef<UiScriptEntry>[]>(
    () =>
      scriptColumns({
        options: { shell: shellOptions, platform: platformOptions, author: authorOptions },
        renderRowActions,
      }),
    [renderRowActions, shellOptions, platformOptions, authorOptions],
  );

  const filterGroups = useMemo(
    () => [
      { id: 'shellType', title: 'Shell Type', options: shellOptions },
      { id: 'supportedPlatforms', title: 'OS', options: platformOptions },
      { id: 'authorId', title: 'Added by', options: authorOptions },
    ],
    [shellOptions, platformOptions, authorOptions],
  );

  const columnFilters = useMemo(
    () =>
      Object.entries(tableFilters)
        .filter(([, value]) => value && value.length > 0)
        .map(([id, value]) => ({ id, value })),
    [tableFilters],
  );

  const handleColumnFiltersChange = useCallback(
    // TanStack's updater signature: either the next state or a reducer over it.
    (updater: ColumnFilterState | ((prev: ColumnFilterState) => ColumnFilterState)) => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const nextFilters: Record<string, string[]> = {};
      for (const f of next) {
        nextFilters[f.id] = Array.isArray(f.value) ? (f.value as string[]) : [String(f.value)];
      }
      onFilterChange(nextFilters);
    },
    [columnFilters, onFilterChange],
  );

  const table = useDataTable<UiScriptEntry>({
    data: transformedScripts,
    columns,
    getRowId: (row: UiScriptEntry) => row.id,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange: handleColumnFiltersChange,
  });

  const scriptRowHref = useCallback((script: UiScriptEntry) => routes.scripts.details(script.id), []);

  const hasActiveFilters = hasTagFilter || Object.values(tableFilters).some(values => values.length > 0);
  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager, so First stays reachable.
  const noMingo = useMingoHidden();
  const showEmptyState =
    !debouncedSearch && !hasActiveFilters && !isPending && pager.isFirstPage && transformedScripts.length === 0;

  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  const guideButton = onboardingGuideButton('scripts');

  if (showEmptyState && archived) {
    return (
      <EmptyState
        icon={<BoxArchiveIcon />}
        title="No archived scripts"
        description="Scripts you archive will be moved here. They stay out of the main list but can be reviewed any time."
      />
    );
  }

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<BracketCurlyIcon />}
        title="No scripts yet"
        description="Reusable code snippets you run on devices to automate tasks, fix issues, or collect data will be displayed here."
        actions={[
          { icon: <PlayIcon />, label: 'Run on one device or push to many at once' },
          { icon: <TerminalIcon />, label: 'Write in PowerShell, Bash, Python, or Batch' },
          ...(noMingo
            ? []
            : [
                {
                  // The slot's own size (16px, 24px from content-md), as its neighbours' glyphs.
                  icon: <AgentMark agent="mingo" className="size-full" />,
                  label: 'Let Mingo suggest or generate scripts for you',
                },
              ]),
        ]}
        {...guideButton}
      />
    );
  }

  return (
    <>
      <LiveTable
        isPending={isPending}
        table={table}
        pageSize={PAGE_SIZE}
        totalCount={filteredCount}
        {...gridTableProps(tableLayout)}
        emptyState={oneLineEmptyState(
          debouncedSearch
            ? `No scripts found matching "${debouncedSearch}". Try adjusting your search.`
            : 'No scripts found. Try adjusting your filters or add a new script.',
        )}
        rowHref={scriptRowHref}
        pager={paged.pager}
        refresh={paged.refresh}
      />

      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={onMobileFilterClose}
        filterGroups={filterGroups}
        onFilterChange={onFilterChange}
        currentFilters={tableFilters}
      />

      {archived ? (
        <RestoreScriptModal
          open={confirmTarget !== null}
          onOpenChange={open => !open && setConfirmTarget(null)}
          onConfirm={handleConfirmArchive}
          isPending={isUnarchiving}
        />
      ) : (
        <ArchiveScriptModal
          open={confirmTarget !== null}
          onOpenChange={open => !open && setConfirmTarget(null)}
          onConfirm={handleConfirmArchive}
          isPending={isArchiving}
        />
      )}
    </>
  );
}

// ----------------------------------------------------------------
// The table before its first answer
// ----------------------------------------------------------------

/** The columns before the first answer: the funnels pending, the rows' own action drawn inert. */
const LOADING_COLUMNS = scriptColumns({ options: null, renderRowActions: renderRowMenuPending });
const ARCHIVED_LOADING_COLUMNS = scriptColumns({
  options: null,
  renderRowActions: () => <UnarchiveButton label={UNARCHIVE_LABEL} />,
});

/**
 * The table's layout props, the same for the loaded table and its loading form. The grid keeps the viewer's
 * column layout under the list's key; `LiveTable` does not pass it on while the table draws card rows.
 */
function gridTableProps(tableLayout: TableLayout) {
  return { layout: tableLayout, settings: SCRIPTS_TABLE_SETTINGS.scripts } as const;
}

/**
 * The scripts list, with its own boundary: in its scope the reader draws the table's loading form. A cursor the server
 * refuses drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 */
function ScriptsTableList(props: ScriptsTableContentProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <ScriptsTableListLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard), under the
 * stale-cursor boundary above. */
function ScriptsTableListLoading(props: ScriptsTableContentProps) {
  return (
    <LoadingSuspense label="Loading scripts">
      <ScriptsTableListReader {...props} />
    </LoadingSuspense>
  );
}

function ScriptsTableListReader(props: ScriptsTableContentProps) {
  // A top-level page (no prefix): the loaded table's row above the rows, the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(undefined);
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no
  // read; the pager is drawn, waiting.
  if (useLoadingScope())
    return (
      <LiveTable
        columns={props.archived ? ARCHIVED_LOADING_COLUMNS : LOADING_COLUMNS}
        pageSize={PAGE_SIZE}
        {...gridTableProps(props.tableLayout)}
        {...controls}
      />
    );
  return <ScriptsTableContent {...props} />;
}

// ----------------------------------------------------------------
// Outer shell — layout + URL state
// ----------------------------------------------------------------

interface ScriptsTableProps {
  /** When true, lists archived scripts (status = ARCHIVED) with a back button instead of the Archive/Add actions. */
  archived?: boolean;
}

export function ScriptsTable({ archived = false }: ScriptsTableProps = {}) {
  const router = useRouter();
  const handleBack = useSafeBack(routes.scripts.list);

  // A top-level page, so no prefix. A change to the search, a funnel or the tags drops the pager's cursor in the SAME
  // URL write (one history entry on page 2+, so Back returns to the old view).
  const { params, setParam, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      shellType: { type: 'array', default: [] },
      supportedPlatforms: { type: 'array', default: [] },
      authorId: { type: 'array', default: [] },
      tagIds: { type: 'array', default: [] },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const pager = useCursorPager({ pageSize: PAGE_SIZE, ...PAGED_LISTS.scripts, resetOn: JSON.stringify(params) });

  // Local search input keeps typing responsive; the shared hook debounces it to
  // the URL param and guards the back/forward sync-down against clobbering typing.
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(
    params.search,
    value => setParam('search', value),
    300,
  );

  const [isEmpty, setIsEmpty] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  // The new grid table, behind the app's one table flag; card rows while it is off.
  const tableGate = useTableGridGate();

  const backendFilters: ScriptFilterInput = useMemo(() => {
    const shells = params.shellType.map(shellToEnum);
    const supportedPlatforms = platformsToEnums(params.supportedPlatforms);
    // Default scripts() (null statuses) returns ACTIVE + ARCHIVED together; scope
    // each page explicitly so the archive lives on its own list.
    return {
      statuses: [archived ? ScriptStatus.ARCHIVED : ScriptStatus.ACTIVE],
      ...(shells.length > 0 && { shells }),
      ...(supportedPlatforms.length > 0 && { supportedPlatforms }),
      ...(params.authorId.length > 0 && { authorIds: params.authorId }),
      ...(params.tagIds.length > 0 && { tagIds: params.tagIds }),
    };
  }, [archived, params.shellType, params.supportedPlatforms, params.authorId, params.tagIds]);

  // Deferred query variables: on a filter/search/page interaction the table keeps
  // rendering the current rows (dimmed) while the refetch is in flight, instead of
  // dropping to the Suspense skeleton. The dropdown state (`tableFilters`) stays
  // live so the checkboxes respond instantly. The query reads the search from the
  // URL, not the box's debounced value: the URL write that carries a new search
  // drops the cursor in the same navigation, so the two never meet in one request.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    backendFilters,
    params.search,
    pager.variables,
  );

  const tableFilters = useMemo(
    () => ({
      shellType: params.shellType,
      supportedPlatforms: params.supportedPlatforms,
      authorId: params.authorId,
    }),
    [params.shellType, params.supportedPlatforms, params.authorId],
  );

  const handleFilterChange = useCallback(
    (columnFilters: Record<string, string[]>) => {
      setParams({
        shellType: columnFilters.shellType || [],
        supportedPlatforms: columnFilters.supportedPlatforms || [],
        authorId: columnFilters.authorId || [],
      });
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    },
    [setParams],
  );

  const handleNewScript = useCallback(() => {
    router.push(routes.scripts.new);
  }, [router]);

  const handleOpenArchive = useCallback(() => {
    router.push(routes.scripts.archived);
  }, [router]);

  // Archived list has no header actions (back button only); the active list shows
  // Archive (→ archived page) + Add Script. "Edit Categories" is intentionally omitted.
  const addRequires = usePermissionRequirement('SCRIPT_LIBRARY_MANAGE');
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_SCRIPT, addRequires);
  const actions = useMemo(
    () =>
      archived
        ? []
        : [
            {
              label: 'Archive',
              variant: 'outline' as const,
              icon: <BoxArchiveIcon className="h-6 w-6 text-ods-text-secondary" />,
              onClick: handleOpenArchive,
            },
            {
              label: 'Add Script',
              variant: (isEmpty ? 'accent' : 'outline') as 'accent' | 'outline',
              icon: (
                <PlusCircleIcon size={24} className={isEmpty ? 'text-ods-text-on-accent' : 'text-ods-text-secondary'} />
              ),
              onClick: handleNewScript,
              requires: addRequires,
              iconAction: generateWithAi,
            },
          ],
    [archived, handleNewScript, handleOpenArchive, isEmpty, generateWithAi, addRequires],
  );

  const mobileFilterButton = (
    <Button
      variant="outline"
      size="icon"
      className="content-md:hidden"
      onClick={() => setMobileFilterOpen(true)}
      aria-label="Open filters"
      leftIcon={<Filter02Icon className="text-ods-text-primary" />}
    />
  );

  return (
    <PageLayout
      title={archived ? 'Archived Scripts' : 'Scripts'}
      backButton={archived ? { label: 'Back', onClick: handleBack } : undefined}
      actions={actions.length > 0 ? actions : undefined}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <DataTable.Frame className="flex flex-col">
        {!isEmpty && (
          <DataTable.Frame.Toolbar className="-mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-xxs)] px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]">
            <ScriptsTagFilter
              search={searchInput}
              onSearchChange={setSearchInput}
              tagIds={params.tagIds}
              onTagIdsChange={ids => setParam('tagIds', ids)}
              filterButton={mobileFilterButton}
              archived={archived}
            />
          </DataTable.Frame.Toolbar>
        )}

        {/* Until the flag answers the list is its loading form: a guess would draw one table and replace it. */}
        <LoadingWhen loading={tableGate === 'loading'}>
          <ScriptsTableList
            backendFilters={deferredFilters}
            debouncedSearch={deferredSearch}
            tableFilters={tableFilters}
            hasTagFilter={params.tagIds.length > 0}
            isPending={isPending}
            onFilterChange={handleFilterChange}
            onEmptyChange={setIsEmpty}
            mobileFilterOpen={mobileFilterOpen}
            onMobileFilterClose={() => setMobileFilterOpen(false)}
            archived={archived}
            tableLayout={tableLayoutFor(tableGate)}
            pager={pager}
            pageVariables={deferredPage}
          />
        </LoadingWhen>
      </DataTable.Frame>
    </PageLayout>
  );
}
