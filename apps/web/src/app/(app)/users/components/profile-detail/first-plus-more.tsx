import { FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** "priya.r@gmail.com +1": a long value is cut, never the count; every value is in the tooltip where there are more. */
export function FirstPlusMore({ values }: { values: readonly string[] }) {
  const [first, ...others] = values;
  return (
    <FloatingTooltip content={values.join(', ')} disabled={values.length < 2} as="span" triggerClassName="min-w-0">
      <span className="flex min-w-0">
        <span className="truncate">{first}</span>
        {others.length > 0 && <span className="shrink-0 whitespace-pre">{` +${others.length}`}</span>}
      </span>
    </FloatingTooltip>
  );
}
