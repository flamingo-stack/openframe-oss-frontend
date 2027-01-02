import {
  type ColumnCrumbs,
  type PageBreadcrumbParent,
  PageTrailSlot,
  useColumnCrumbs,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, type ReactNode } from 'react';

/**
 * What the tests of a page's header breadcrumbs share (CU-17tkuw6dnq7): the page mounted in an enabled
 * `PageTrailSlot`, as the work-area column mounts it, beside a probe that reads what the page handed the header.
 * A test that mocks `PageLayout` / `TitleBlock` makes its mock call `useHandPageTrail(breadcrumbs, { title, loading })`,
 * as the real `TitleBlock` does, or the page hands the header nothing.
 */

/** What the column header draws from: the page's title and the levels between the module and it. */
export interface CrumbsRead {
  title: string | null;
  titleLoading: boolean;
  parents: PageBreadcrumbParent[];
}

const PROBE = 'column-crumbs';

/** The `onLeave` each probe holds, by its element: what a crumb runs before it leaves the page. */
const leaves = new WeakMap<Element, ColumnCrumbs['onLeave']>();

function CrumbsProbe() {
  const crumbs = useColumnCrumbs();
  if (!crumbs) return null;
  const read: CrumbsRead = {
    title: crumbs.title ?? null,
    titleLoading: crumbs.titleLoading,
    parents: [...crumbs.parents],
  };
  return (
    <output
      data-testid={PROBE}
      ref={element => {
        if (element) leaves.set(element, crumbs.onLeave);
      }}
    >
      {JSON.stringify(read)}
    </output>
  );
}

/** The page in its work-area column, with the probe beside it. */
export function InColumn({ children }: { children: ReactNode }) {
  return (
    <PageTrailSlot enabled>
      <CrumbsProbe />
      {children}
    </PageTrailSlot>
  );
}

/** What the page handed the header, or null when it handed nothing (no breadcrumbs, no slot). */
export function readCrumbs(container: ParentNode = document): CrumbsRead | null {
  const text = container.querySelector(`[data-testid="${PROBE}"]`)?.textContent;
  return text ? (JSON.parse(text) as CrumbsRead) : null;
}

/** What a crumb runs before it takes the user off the page (the page's `onLeave`). */
export function leaveByCrumb(container: ParentNode = document): void {
  const probe = container.querySelector(`[data-testid="${PROBE}"]`);
  if (!probe) throw new Error('The page handed the header no crumbs');
  act(() => void leaves.get(probe)?.('/'));
}
