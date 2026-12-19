'use client';

import { registerEmbedAuthAdapter } from '@/lib/embed-auth-adapter';
import { sendPlaybooksPastTheSharedRouter } from '@/lib/preview-router';
import { registerEmbedShims } from '@/lib/register-embed-shims';

// PREVIEW of PR 1081: delete with `lib/preview-router.ts` before this PR merges.
sendPlaybooksPastTheSharedRouter();
registerEmbedShims();
// Here so every page has it from the root layout's load (`lib/embed-auth-adapter.ts` has why).
registerEmbedAuthAdapter();

export function EmbedShimRegistration() {
  return null;
}
