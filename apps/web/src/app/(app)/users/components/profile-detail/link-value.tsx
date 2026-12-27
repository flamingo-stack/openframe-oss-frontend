import { TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';

const LINK_TEXT_CLASSES = 'text-ods-accent group-hover:underline';

/** A cell's value that leads somewhere: a page of the app, or a mail address. */
export function LinkValue({ href, children }: { href: string; children: string }) {
  const text = (
    <TruncateText as="span" className={LINK_TEXT_CLASSES}>
      {children}
    </TruncateText>
  );
  if (href.startsWith('mailto:')) {
    return (
      <a href={href} className="group">
        {text}
      </a>
    );
  }
  return (
    <Link href={href} className="group">
      {text}
    </Link>
  );
}
