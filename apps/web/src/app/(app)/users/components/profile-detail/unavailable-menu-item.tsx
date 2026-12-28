import { type ActionsMenuItem, FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * The two lines the menu draws for an item with a hint, and the reason beside the menu while the row is pointed at.
 * The menu gives a row of our own less padding and a wider gap than its rows have: the spacing here makes up for both.
 */
function UnavailableBody({ label, reason }: { label: string; reason: string }) {
  return (
    <>
      <span className="-ml-[var(--spacing-system-xxs)] flex min-w-0 flex-col py-[var(--spacing-system-xs)] text-ods-text-secondary">
        <span className="font-medium text-h4">{label}</span>
        <span className="text-h6">Not available</span>
      </span>
      {/* A disabled row takes no pointer, so the tooltip's own trigger covers it. */}
      <FloatingTooltip content={reason} side="left" as="span" triggerClassName="pointer-events-auto absolute inset-0">
        {null}
      </FloatingTooltip>
    </>
  );
}

/**
 * An item of the "…" menu that the account does not take (Figma IAM, 3.15): off, "Not available" under its name, and
 * the reason in a tooltip. `description` is what assistive technology reads of it, so there it is the reason itself.
 */
export function unavailableMenuItem(
  item: Pick<ActionsMenuItem, 'id' | 'label' | 'icon'>,
  reason: string,
): ActionsMenuItem {
  return {
    ...item,
    disabled: true,
    description: reason,
    content: <UnavailableBody label={item.label} reason={reason} />,
  };
}
