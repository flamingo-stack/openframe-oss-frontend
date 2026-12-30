'use client';

import { appLinkEnvironmentOfApp, isWorkspaceHost } from '@flamingo-stack/openframe-frontend-core/app-links';
import { LoadingStatus } from '@flamingo-stack/openframe-frontend-core/components';
import { useEffect } from 'react';
import { routes } from '@/lib/routes';
import { SsoJoinCardLayout } from '../components/sso-join-card-layout';
import { readKnownWorkspace } from '../utils/known-workspace';

/** The workspace last found by email on this address, when it is one of this environment's; else sign-in. */
function destination(): string {
  const environment = appLinkEnvironmentOfApp(window.location.hostname);
  const workspace = readKnownWorkspace();
  return environment && workspace && isWorkspaceHost(workspace, environment)
    ? `https://${workspace}/`
    : `${routes.auth.root}/`;
}

/**
 * An open link on its way to the web when the hub's launch page knows no workspace. The link itself waits in the
 * `of_open` cookie; this page only finds where to go, because what sign-in remembers stays on this address.
 */
export default function AuthOpenPage() {
  useEffect(() => {
    window.location.replace(destination());
  }, []);

  return (
    <SsoJoinCardLayout>
      <LoadingStatus label="Opening OpenFrame" />
    </SsoJoinCardLayout>
  );
}
