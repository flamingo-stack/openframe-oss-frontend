import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { SquareAvatar } from '@flamingo-stack/openframe-frontend-core/components/ui';

/**
 * A list's pictures for a form's field, as the ticket form draws its customers and assignees: the list's `iconOf`, a
 * function the list calls per row (never mounted as a component). Build it in a `useMemo` on the list's data, or the
 * field the list hands its rows to sees a new `iconOf` on every render.
 */
export function itemAvatars(variant: 'round' | 'square', pictures: ReadonlyMap<string, string | undefined>) {
  return function itemAvatar({ id, label }: ChatContextItem) {
    return <SquareAvatar src={pictures.get(id)} alt={label} fallback={label} size="sm" variant={variant} />;
  };
}
