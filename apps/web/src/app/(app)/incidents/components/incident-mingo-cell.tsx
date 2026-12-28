import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MingoAction } from '../hooks/use-fix-with-mingo';

/**
 * The Mingo button, as `mingoActionFor` decides it. While the row is read it is drawn real, and inert. `grid`: the
 * bare 40px button of a grid table's action column, where a card row draws the outlined one.
 */
export function IncidentMingoCell({ row, grid = false }: { row: { mingoAction?: MingoAction }; grid?: boolean }) {
  const inScope = useLoadingScope();
  const action = inScope ? undefined : row.mingoAction;
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={action?.onClick}
        variant={grid ? 'transparent' : 'outline'}
        size="icon"
        leftIcon={<AgentMark agent="mingo" className="size-5" />}
        aria-label={action?.label ?? 'Mingo'}
        title={action?.label}
        disabled={action ? action.disabled : true}
        loading={action?.loading}
        className={grid ? GRID_ACTION_BUTTON_CLASS : 'bg-ods-card'}
      />
    </div>
  );
}
