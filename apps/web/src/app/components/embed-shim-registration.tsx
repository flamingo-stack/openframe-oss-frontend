'use client';

import { registerEmbedAuthAdapter } from '@/lib/embed-auth-adapter';
import { readPlaybooksFromPreviewHub } from '@/lib/preview-hub';
import { registerEmbedShims } from '@/lib/register-embed-shims';

// PREVIEW of PR 1081: delete with `lib/preview-hub.ts` before this PR merges.
readPlaybooksFromPreviewHub();
registerEmbedShims();
// Here so every page has it from the root layout's load (`lib/embed-auth-adapter.ts` has why).
registerEmbedAuthAdapter();

export function EmbedShimRegistration() {
  return null;
}
