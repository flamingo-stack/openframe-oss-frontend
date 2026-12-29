import { FloatingTooltip } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';

/**
 * "priya.r@gmail.com +1": a long value is cut, never the count; every value is in the tooltip where there are more.
 * `href` makes it a link, to the page of the first.
 */
export function FirstPlusMore({ values, href }: { values: readonly string[]; href?: string }) {
  const [first, ...others] = values;
  const text = (
    <span className="flex min-w-0">
      <span className="truncate">{first}</span>
      {others.length > 0 && <span className="shrink-0 whitespace-pre">{` +${others.length}`}</span>}
    </span>
  );
  return (
    <FloatingTooltip content={values.join(', ')} disabled={values.length < 2} as="span" triggerClassName="min-w-0">
      {href ? (
        <Link href={href} className="text-ods-accent hover:underline">
          {text}
        </Link>
      ) : (
        text
      )}
    </FloatingTooltip>
  );
}
