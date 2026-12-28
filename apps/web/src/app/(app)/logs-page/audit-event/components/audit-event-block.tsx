'use client';

import type { ReactNode } from 'react';

/** The card a block of the event page draws its content on (the chain, the fields, the changes, the message). */
export const AUDIT_EVENT_CARD_CLASS =
  'w-full rounded-[6px] border border-ods-border bg-ods-card p-[var(--spacing-system-s)] content-md:p-[var(--spacing-system-m)]';
/** The value-over-label cells of a block, in as many columns as the content width holds. */
export const AUDIT_EVENT_FIELDS_CLASS =
  'grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2 content-lg:grid-cols-4';

/** A link in a block's text (a customer, a device, its Activity). */
export const AUDIT_EVENT_LINK_CLASS = 'text-ods-accent transition-colors hover:text-ods-accent-hover hover:underline';

/** A titled block of the event page, its heading as the JSON panels write theirs. */
export function AuditEventBlock({
  title,
  children,
  'data-loading-optional': loadingOptional,
}: {
  title: string;
  children: ReactNode;
  /** A block some events lack (the chain, the message): the loading standard's mark, put on the section. */
  'data-loading-optional'?: boolean;
}) {
  return (
    <section
      aria-label={title}
      className="flex w-full flex-col gap-[var(--spacing-system-sf)]"
      data-loading-optional={loadingOptional}
    >
      <h3 className="text-ods-text-secondary text-h5">{title}</h3>
      {children}
    </section>
  );
}
