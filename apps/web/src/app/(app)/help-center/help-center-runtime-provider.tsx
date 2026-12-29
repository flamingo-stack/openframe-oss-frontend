'use client';

import { EndpointsRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import type { ReactNode } from 'react';
import { CONTENT_ENDPOINTS } from './endpoints';

/**
 * What the lib's shared pages need under `/help-center` beside the app-wide chat runtime
 * (`OpenframeChatRuntimeProvider`, which they read for navigation and sign-in): the content endpoints. The ticket form
 * wraps the lib `<ContactForm>`, which throws without them.
 */
export function HelpCenterRuntimeProvider({ children }: { children: ReactNode }) {
  return <EndpointsRuntimeContext.Provider value={CONTENT_ENDPOINTS}>{children}</EndpointsRuntimeContext.Provider>;
}
