import { UserPlusIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';

/** The ghost avatar of a ticket nobody has: in the ASSIGNED column and on the filter's "Unassigned" row. */
export function UnassignedAvatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full border border-ods-border text-ods-text-secondary',
        className,
      )}
    >
      <UserPlusIcon className="size-4" />
    </span>
  );
}
