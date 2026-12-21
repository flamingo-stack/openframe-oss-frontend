'use client';

/**
 * Shared bits for the per-type context-item components (the host data layer
 * behind the lib's `ChatContextPickerConfig.renderItems`). Each component
 * fetches with its own hook (react-relay / TanStack) and renders the lib's
 * `<ContextItemsList>`.
 */

import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';

/** Page size for every source (matches the picker's skeleton count). */
export const MINGO_CONTEXT_PAGE_SIZE = 10;

/** Props every per-type items component receives from `renderItems`. */
export interface ContextItemsProps {
  /** Debounced search text from the picker. */
  query: string;
  selectedKeys: Set<string>;
  onToggle: (item: ChatContextItem) => void;
  atLimit: boolean;
  /** How many items to read at once: a form's field asks for more than the picker's page. */
  pageSize?: number;
}
