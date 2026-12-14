import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { SquareAvatar } from '@flamingo-stack/openframe-frontend-core/components/ui';

/** A list's pictures for a form's field, as the ticket form draws its customers and assignees. */
export function itemAvatars(variant: 'round' | 'square', pictures: ReadonlyMap<string, string | undefined>) {
  return function ItemAvatar({ id, label }: ChatContextItem) {
    return <SquareAvatar src={pictures.get(id)} alt={label} fallback={label} size="sm" variant={variant} />;
  };
}
