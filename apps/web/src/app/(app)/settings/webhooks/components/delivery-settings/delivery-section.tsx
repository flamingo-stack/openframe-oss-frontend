import type { ReactNode } from 'react';

interface DeliverySectionProps {
  title: string;
  description: string;
  children: ReactNode;
}

/** A titled card of the delivery settings; its fields two to a row where the page is wide enough. */
export function DeliverySection({ title, description, children }: DeliverySectionProps) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)]">
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <h2 className="text-ods-text-primary text-h3">{title}</h2>
        <p className="text-ods-text-secondary text-h6">{description}</p>
      </div>
      <div className="grid grid-cols-1 gap-x-[var(--spacing-system-l)] gap-y-[var(--spacing-system-lf)] content-md:grid-cols-2">
        {children}
      </div>
    </section>
  );
}
