import {
  ColumnBackSlot,
  type ColumnParent,
  useColumnCrumbs,
} from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, type ReactNode } from 'react';

/**
 * What the tests of a page's header breadcrumbs share (CU-17tkuw6dnq7): the page mounted in an enabled
 * `ColumnBackSlot`, as the work-area column mounts it, beside a probe that reads what the page handed the header.
 * A test that mocks `PageLayout` / `TitleBlock` makes its mock call `useHandColumnBack(backButton, { title, loading })`,
 * as the real `TitleBlock` does, or the page hands the header nothing.
 */

/** What the column header draws from: the page's title and the levels between the module and it. */
export interface CrumbsRead {
  title: string | null;
  titleLoading: boolean;
  parents: ColumnParent[];
}

const PROBE = 'column-crumbs';
const LEAVE = 'column-crumbs-leave';

function CrumbsProbe() {
  const crumbs = useColumnCrumbs();
  if (!crumbs) return null;
  const read: CrumbsRead = {
    title: crumbs.title ?? null,
    titleLoading: crumbs.titleLoading,
    parents: [...crumbs.parents],
  };
  return (
    <>
      <output data-testid={PROBE}>{JSON.stringify(read)}</output>
      <button type="button" data-testid={LEAVE} onClick={() => crumbs.onLeave?.()} />
    </>
  );
}

/** The page in its work-area column, with the probe beside it. */
export function InColumn({ children }: { children: ReactNode }) {
  return (
    <ColumnBackSlot enabled>
      <CrumbsProbe />
      {children}
    </ColumnBackSlot>
  );
}

/** What the page handed the header, or null when it handed nothing (no Back, no slot). */
export function readCrumbs(container: ParentNode = document): CrumbsRead | null {
  const text = container.querySelector(`[data-testid="${PROBE}"]`)?.textContent;
  return text ? (JSON.parse(text) as CrumbsRead) : null;
}

/** What a crumb runs before it takes the user off the page (the page's `onLeave`). */
export function leaveByCrumb(container: ParentNode = document): void {
  const button = container.querySelector<HTMLButtonElement>(`[data-testid="${LEAVE}"]`);
  if (!button) throw new Error('The page handed the header no crumbs');
  act(() => button.click());
}
