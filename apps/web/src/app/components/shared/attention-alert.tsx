import { AlertTriangleIcon, InfoCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Alert } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { HTMLAttributes, ReactNode } from 'react';

/**
 * The design system's "Alert" callout (Figma: triangle icon, bold title, a caption line under it), over the core
 * lib's `Alert` in its `warning` or `error` variant. For a notice that explains a state, not a form error: the
 * device page when an agent does not run on the device's OS, the install steps' macOS requirement, the held emails
 * waiting for review (with its Review button as `action`). `info` is the outlined one with the info circle (the
 * recovery key's audit notice); `neutral` is outlined too, with the triangle and a grey caption (a state that asks
 * for nothing: a wiped device's old recovery key, a lock on its way). The lib's default variant has no ODS colours, so
 * both are drawn here.
 *
 * The design's v2 attention colours (error/warning sec, border, text) are not ODS tokens yet; the lib variant's
 * tokens stand in for them.
 */
export function AttentionAlert({
  variant,
  title,
  description,
  action,
  ...rest
}: {
  variant: 'warning' | 'error' | 'info' | 'neutral';
  title: ReactNode;
  description?: ReactNode;
  /** What the notice leads to (a button), at its end. */
  action?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'title'>) {
  const info = variant === 'info';
  const outlined = info || variant === 'neutral';
  return (
    <Alert
      variant={outlined ? 'default' : variant}
      // A standing notice, not an interruption: announced politely (the lib's default is role="alert").
      role="status"
      className={cn(
        'flex items-center gap-[var(--spacing-system-mf)] rounded-[6px] p-[var(--spacing-system-mf)]',
        outlined && 'border-ods-border bg-ods-card text-ods-text-primary',
      )}
      {...rest}
    >
      <span className={cn('shrink-0', outlined && 'text-ods-text-secondary')} aria-hidden>
        {info ? <InfoCircleIcon size={20} /> : <AlertTriangleIcon size={20} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <p className="break-words text-h3">{title}</p>
        {description ? (
          <p className={cn('break-words text-h6', variant === 'neutral' && 'text-ods-text-secondary')}>{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </Alert>
  );
}
