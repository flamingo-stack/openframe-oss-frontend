import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** Column layout of the OS updates table (design 6489:155548) — data only, see `table-column-layout.ts`. */
export const OS_UPDATES_COLUMNS = {
  name: { id: 'name', header: 'Update', width: 'flex-1 min-w-0' },
  kb: { id: 'kb', header: 'KB', width: 'w-[120px]', hideAt: 'xl' },
  classification: { id: 'classifications', header: 'Type', width: 'w-[120px]', hideAt: 'md' },
  severity: { id: 'severities', header: 'Severity', width: 'w-[104px] content-md:w-[136px]' },
  // AGE: since Microsoft released it. Sorts by the release date (`publishedAt`).
  age: { id: 'publishedAt', header: 'Age', width: 'w-[96px]', hideAt: 'md', sortable: true },
  // Shed first: each step sheds what would cut the name below ~160px, and Type, Severity and Age carry the controls.
  installed: { id: 'installed', header: 'Installed', width: 'w-[160px]', hideAt: 'lg' },
  // The median score of the devices that installed it; shed with KB until both fit beside the name.
  stability: { id: 'stability', header: 'Stability', width: 'w-[120px]', hideAt: 'xl' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The funnels, keyed by the column each sits on — also their URL params and `OsUpdateFilterInput`'s fields. */
export const OS_UPDATES_FILTER_KEYS = [OS_UPDATES_COLUMNS.classification.id, OS_UPDATES_COLUMNS.severity.id] as const;

export const OS_UPDATES_SORTABLE_IDS = [OS_UPDATES_COLUMNS.age.id] as const;

/** The backend caps a page at 100; the design pages the list by 10, as every Software list. */
export const OS_UPDATES_PAGE_SIZE = 10;

/** The table's column-settings key (widths, hidden columns), shared by its loaded and loading forms. */
export const OS_UPDATES_SETTINGS_KEY = 'os-updates';
