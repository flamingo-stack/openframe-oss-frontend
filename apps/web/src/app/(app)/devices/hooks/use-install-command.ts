import type { OSPlatformId } from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo, useSyncExternalStore } from 'react';
import type { TagEntry } from '@/app/components/shared/tags';
import type { AgentInstallRequest } from '@/lib/native-shell';
import { isAppShell } from '@/lib/platform';
import { runtimeEnv } from '@/lib/runtime-config';
import { selectUser, useAuthStore } from '@/stores';
import type { RemoteAccessMode } from '../types/remote-access';
import { buildInstallCommand, buildRegisterCommand, buildRemoteAccessModeArgs } from '../utils/device-command-utils';
import { useAgentLogKey } from './use-agent-log-key';
import { useClientDownload } from './use-client-download';
import { useRegistrationSecret } from './use-registration-secret';

/**
 * Where the registration secret stands. Every command this hook builds carries it as `--initialKey`, so a page draws a
 * command only when it is `ready`: while it is `loading` the command area is a skeleton, and when its request `failed`
 * the page says so and offers `retrySecret`. A command drawn before then would read `--initialKey` with nothing after
 * it, and a copy of it is refused (CU-17tkuw6e5x3).
 */
export type RegistrationSecretStatus = 'loading' | 'ready' | 'failed';

/** What the page says when the secret's request failed: in the command area, and in the toast of a refused copy. */
export const SECRET_LOAD_FAILED = 'Registration secret could not be loaded';

/** The toast of a copy (or a local install) refused because the secret is not there, by where it stands. */
export function secretUnavailableToast(status: Exclude<RegistrationSecretStatus, 'ready'>) {
  return {
    title: 'Secret unavailable',
    description: status === 'failed' ? SECRET_LOAD_FAILED : 'Registration secret not loaded yet',
    variant: 'destructive' as const,
  };
}

interface UseInstallCommandOptions {
  organizationId: string;
  platform: OSPlatformId;
  tags?: TagEntry[];
  /** The device's own remote access mode; null/absent = follows its customer (no flag). */
  remoteAccessMode?: RemoteAccessMode | null;
  /**
   * For a device that is already enrolled: the agent re-registers under its saved machine id, and
   * an install-time `--userId` would make whoever copied the command the one who added the device.
   * Without it the server keeps the stored value.
   */
  reinstall?: boolean;
}

function buildTagArgs(tags: TagEntry[], platform: OSPlatformId): string[] {
  const quote = platform === 'windows' ? '"' : "'";
  return tags.flatMap(tag => tag.values.map(value => `--tag ${quote}${tag.key}=${value}${quote}`));
}

/**
 * An agent pointed at the developer's own box needs to be told so. Takes a
 * `host`, so the local test has to look past a port — `localhost:8443` is still
 * the developer's own box.
 */
function withLocalMode(host: string): string {
  const hostname = host.split(':')[0];
  return hostname === 'localhost' || hostname === '127.0.0.1' ? 'localhost --localMode' : host;
}

/**
 * Host of the tenant gateway this bundle talks to; '' when unresolvable.
 * `host`, not `hostname`: a self-hosted gateway on a non-default port has to
 * keep it or the agent calls the wrong endpoint.
 */
function tenantGatewayHost(): string {
  const url = runtimeEnv.tenantHostUrl();
  if (!url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/**
 * The host the enrolling agent must call home to.
 *
 * `window.location` answers that on the web only. Both native shells serve the
 * bundle from their own origin — `capacitor://localhost` on the phone,
 * `tauri://localhost` on the desktop — so reading it there produced
 * `localhost --localMode`, an install command that points the agent at the
 * device the console is running on and puts it in local mode. In a shell the
 * tenant host is the one the app is already making every API call against:
 * build-time `NEXT_PUBLIC_TENANT_HOST_URL`, else the host learned at login.
 *
 * Reads `window` unguarded: this is `useSyncExternalStore`'s `getSnapshot`, and
 * React only calls it in the browser — `getServerSnapshot` owns the prerender.
 */
function currentServerUrl(): string {
  if (isAppShell()) {
    const host = tenantGatewayHost();
    if (host) return withLocalMode(host);
  }
  return withLocalMode(window.location.host);
}

/** Stands in for a key that is still read: every key is this long, and length alone decides a command's lines. */
const UNREAD_KEY = '0'.repeat(32);

/** The same for the download's machine id, which only the browser makes ('' in the server's HTML): a uuid. */
const UNREAD_MACHINE_ID = '0'.repeat(36);

/** Stands in for the customer while their list is read (none chosen yet): a customer's id is a UUID, this long. */
const UNCHOSEN_ORG_ID = '00000000-0000-0000-0000-000000000000';

/** Nothing here changes mid-session — origin and tenant host are both fixed. */
function subscribe(): () => void {
  return () => {};
}

/** Server snapshot: the prerender has no `window`, then hydration corrects it. */
function getServerSnapshot(): string {
  return 'localhost';
}

export function useInstallCommand({
  organizationId,
  platform,
  tags = [],
  remoteAccessMode = null,
  reinstall = false,
}: UseInstallCommandOptions) {
  const { initialKey, error: secretError, refetch: retrySecret } = useRegistrationSecret();
  // A retry clears the error before it asks again, so the status goes back to `loading` until the answer.
  const secretStatus: RegistrationSecretStatus = initialKey ? 'ready' : secretError ? 'failed' : 'loading';
  // Unlike the install key, nothing waits for it: a command copied before it
  // arrives still enrolls the device (see useAgentLogKey). `undefined` while it
  // is asked, `null` when there is none.
  const logKeyAnswer = useAgentLogKey();
  const logKey = logKeyAnswer ?? undefined;
  // Installing user, so registration can associate the device with whoever ran
  // the command. Populated from /api/me by useAuthSession; optional in the
  // command because the store hydrates a beat after mount.
  const viewerId = useAuthStore(selectUser)?.id;
  const userId = reinstall ? undefined : viewerId;

  // Read through the store rather than a `useMemo`: the prerender has no
  // `window` and answers 'localhost', so computing this during the first client
  // render put a different command in the HTML than the one React hydrated
  // with. The server's answer carries through hydration and is corrected right
  // after, which is also what makes the shell branch above safe to take.
  const serverUrl = useSyncExternalStore(subscribe, currentServerUrl, getServerSnapshot);
  // The download base and the `x-machine-id` value ('' until hydration); the page
  // rotates the id after every copy (see useClientDownload).
  const { downloadBaseUrl, machineId, rotateMachineId } = useClientDownload();

  const additionalArgs = useMemo(
    () => [...buildTagArgs(tags, platform), ...buildRemoteAccessModeArgs(remoteAccessMode)],
    [tags, platform, remoteAccessMode],
  );

  const command = useMemo(
    () =>
      buildInstallCommand({
        platform,
        serverUrl,
        initialKey,
        logKey,
        orgId: organizationId,
        downloadBaseUrl,
        machineId,
        userId,
        additionalArgs,
      }),
    [initialKey, logKey, additionalArgs, platform, organizationId, serverUrl, downloadBaseUrl, machineId, userId],
  );

  // Step 2 of the package-manager install flow (step 1 installs the binary, so
  // no download URL here — the agent is already on the machine).
  const registerCommand = useMemo(
    () =>
      buildRegisterCommand({
        platform,
        serverUrl,
        initialKey,
        logKey,
        orgId: organizationId,
        userId,
        additionalArgs,
      }),
    [initialKey, logKey, additionalArgs, platform, organizationId, serverUrl, userId],
  );

  // What the command boxes hold their place with while the secret is read: the same commands, as long as they will be.
  // For `CommandBoxLoading.command` only, which neither shows nor copies them.
  const held = {
    platform,
    serverUrl,
    initialKey: UNREAD_KEY,
    // A key still asked for is stood in for; a tenant with none has no `--logKey` in either command.
    logKey: logKeyAnswer === undefined ? UNREAD_KEY : logKey,
    orgId: organizationId || UNCHOSEN_ORG_ID,
    userId,
    additionalArgs,
  };
  const loadingCommand = buildInstallCommand({
    ...held,
    downloadBaseUrl,
    machineId: machineId || UNREAD_MACHINE_ID,
  });
  const loadingRegisterCommand = buildRegisterCommand(held);

  // What a local install needs of the same values: the desktop shell writes the
  // command itself rather than running one from the page (see AgentInstallRequest).
  // Empty stays absent: the copied command leaves the flag out, and the shell refuses it.
  const installRequest: AgentInstallRequest = {
    orgId: organizationId,
    initialKey,
    logKey: logKey || undefined,
    userId: userId || undefined,
  };

  return {
    command,
    registerCommand,
    loadingCommand,
    loadingRegisterCommand,
    secretStatus,
    retrySecret,
    installRequest,
    rotateMachineId,
  };
}
