import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  BellSnoozeIcon,
  CheckCircleIcon,
  Ellipsis01Icon,
  EyeIcon,
  Settings01Icon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionsMenuItem,
  Button,
  type PageActionButton,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { InsightStatus } from '@/generated/schema-enums';
import { groupTransitionsFrom } from './incident-group-transitions';
import type { IncidentGroupTarget, useIncidentGroupActions } from './use-incident-group-actions';

const MENU_ICON_CLASS = 'size-6 text-ods-text-secondary';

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

type GroupActions = Pick<ReturnType<typeof useIncidentGroupActions>, 'acknowledge' | 'requestSnooze' | 'isMutating'>;

/**
 * The status moves the incident's status takes, as menu items: Acknowledge, Snooze (the caller's modal), and Resolve
 * when `onResolve` is given (the caller's dialog; the details page has it as a header button instead).
 */
export function groupStatusMenuItems(
  group: IncidentGroupTarget & { status: string },
  actions: GroupActions,
  onResolve?: () => void,
): ActionsMenuItem[] {
  const transitions = groupTransitionsFrom(group.status);
  const target = { id: group.id, title: group.title };
  const items: ActionsMenuItem[] = [];
  if (transitions.includes(InsightStatus.ACKNOWLEDGED)) {
    items.push({
      id: 'acknowledge',
      label: 'Acknowledge',
      icon: <EyeIcon className={MENU_ICON_CLASS} />,
      disabled: actions.isMutating,
      onClick: () => actions.acknowledge(target),
    });
  }
  if (transitions.includes(InsightStatus.SNOOZED)) {
    items.push({
      id: 'snooze',
      label: 'Snooze',
      icon: <BellSnoozeIcon className={MENU_ICON_CLASS} />,
      disabled: actions.isMutating,
      onClick: () => actions.requestSnooze(target),
    });
  }
  if (onResolve && transitions.includes(InsightStatus.RESOLVED)) {
    items.push({
      id: 'resolve',
      label: 'Resolve',
      icon: <CheckCircleIcon className={MENU_ICON_CLASS} />,
      disabled: actions.isMutating,
      onClick: onResolve,
    });
  }
  return items;
}

/** The grouped list's Settings header button: the tenant's Incident Settings. */
export function incidentSettingsAction(onClick: () => void): PageActionButton {
  return {
    label: 'Settings',
    onClick,
    icon: <Settings01Icon className="h-5 w-5 text-ods-text-secondary" />,
    variant: 'outline',
  };
}
