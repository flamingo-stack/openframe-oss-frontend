import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Ellipsis01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** A row's ⋯ menu trigger in a grid table's action column: the bare 40px button, the column is the box. */
export function gridActionsTrigger(ariaLabel: string) {
  return (
    <Button
      variant="transparent"
      size="icon"
      className={GRID_ACTION_BUTTON_CLASS}
      aria-label={ariaLabel}
      leftIcon={<Ellipsis01Icon className="size-5" />}
    />
  );
}
