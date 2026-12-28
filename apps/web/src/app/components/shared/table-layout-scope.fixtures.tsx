import type { ReactElement } from 'react';
import { mount } from './live-table.fixtures';
import { TableLayoutScope } from './table-layout-scope';

/**
 * What the tests of a table under a page's `TableLayoutScope` share: the table mounted the way its page mounts it,
 * beside the flag's answers and the parts of a grid table every table test looks for.
 */
export {
  fixedViewport,
  gridBodyText,
  gridColumnLines,
  gridColumns,
  gridLineParts,
  gridRoot,
  handBuiltStacks,
  loadingHeaderCells,
  setTableGridFlag,
  settingsGear,
} from './table-grid-flag.fixtures';

/** Mounts a table the way its page does: under the page's scope. */
export function mountInScope(table: ReactElement) {
  return mount(<TableLayoutScope>{table}</TableLayoutScope>);
}
