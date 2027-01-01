/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { Button, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DeviceMissingPage } from '@/app/(app)/devices/components/device-missing-page';
import { RemoteShellDeviceBar } from '@/app/(app)/devices/components/remote-shell/remote-shell-device-bar';
import { RemoteShellStatus } from '@/app/(app)/devices/components/remote-shell/remote-shell-status';
import { useDeviceLevels } from '@/app/(app)/devices/hooks/use-device-column-parents';
import { useDeviceDetails } from '@/app/(app)/devices/hooks/use-device-details';
import { getMeshCentralBlockedCopy, getToolConnectionState } from '@/app/(app)/devices/utils/tool-connection-status';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { MeshControlClient } from '@/lib/meshcentral/meshcentral-control';
import { MeshTunnel, type TunnelState } from '@/lib/meshcentral/meshcentral-tunnel';
import { routes } from '@/lib/routes';

const WINDOWS_POWERSHELL_CMD =
  'powershell -NoLogo -NoProfile 2>nul || "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile 2>nul || "%SystemRoot%\\Sysnative\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile 2>nul || "%ProgramFiles%\\PowerShell\\7\\pwsh.exe" -NoLogo -NoProfile 2>nul || "%ProgramFiles(x86)%\\PowerShell\\7\\pwsh.exe" -NoLogo -NoProfile 2>nul';

export default function RemoteShellPage() {
  // No approval gate here: the approval flow covers remote screen sessions
  // only; the shell keeps its legacy auto-start.
  return <RemoteShellSession />;
}

function RemoteShellSession() {
  const searchParams = useSearchParams();
  const deviceId = searchParams.get('id') ?? '';
  const { toast } = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const safeBackToDevice = useSafeBack(routes.devices.details(deviceId));
  const safeBackToDevices = useSafeBack(routes.devices.list);

  const shellTypeParam = searchParams.get('shellType');
  const shellType = useMemo<'cmd' | 'powershell'>(() => {
    return shellTypeParam === 'powershell' ? 'powershell' : 'cmd';
  }, [shellTypeParam]);

  // In a loading scope it is not known yet whether this person may open the page (`RemoteToolsGate`): the device counts
  // as still read, so no tunnel opens, however soon it answers.
  const waiting = useLoadingScope();
  const { deviceDetails, isLoading, error: deviceError, missing } = useDeviceDetails(deviceId, { polling: false });
  const isDeviceLoading = waiting || isLoading;

  const meshcentralConnection = useMemo(
    () => deviceDetails?.toolConnections?.find(tc => tc.toolType === 'MESHCENTRAL'),
    [deviceDetails],
  );
  const meshcentralState = getToolConnectionState(meshcentralConnection);
  const meshcentralAgentId = !waiting && meshcentralState === 'live' ? meshcentralConnection?.agentToolId : undefined;

  const deviceName = getDeviceName(deviceDetails);

  const organizationName = useMemo(() => {
    return deviceDetails?.organization;
  }, [deviceDetails]);

  // Keep this device as the Mingo "open view" while on the remote-shell surface
  // (the parent detail page unmounted on navigation, clearing its own openView).
  useTrackOpenView(
    deviceDetails ? { type: OPENFRAME_RECORD_KIND.DEVICE, id: deviceId, label: deviceName || deviceId } : null,
    { loading: isDeviceLoading },
  );
  // The header's breadcrumbs: Devices / [<customer> /] <device> / Remote Shell. The unmount stops the tunnel, as Back
  // does.
  useColumnParents(useDeviceLevels(deviceId, deviceDetails, isDeviceLoading));

  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  /**
   * The terminal the terminal effect is building, `null` if it could not. The control effect awaits it: xterm loads
   * in its own chunks, and on a cold cache the authcookie comes back first.
   */
  const terminalReadyRef = useRef<Promise<Terminal | null> | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  /**
   * Teardown for the terminal built inside the async IIFE below. It cannot be a
   * local: the effect's cleanup runs on a different tick and has to reach
   * whatever the IIFE ended up creating.
   */
  const cleanupRef = useRef<(() => void) | null>(null);
  const tunnelRef = useRef<MeshTunnel | null>(null);
  const controlRef = useRef<MeshControlClient | null>(null);
  const [state, setState] = useState<TunnelState>(0);
  const [connecting, setConnecting] = useState(false);
  /** Nothing dials any more: the session did not open, or the tunnel ran out of attempts. */
  const [failed, setFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [terminalNonce, setTerminalNonce] = useState(0);
  /** The shell of the current connection has printed something: PowerShell mode types its start command only then. */
  const [hasReceivedData, setHasReceivedData] = useState(false);
  /**
   * PowerShell mode is CMD plus a typed `powershell` command, once per connection: a reconnect (the agent restarted,
   * as a client reinstall does) opens a new CMD, so both flags reset when the tunnel starts connecting again.
   */
  const powershellCommandSentRef = useRef(false);
  const [isPageReady, setIsPageReady] = useState(false);

  useEffect(() => {
    if (meshcentralAgentId) {
      const timer = setTimeout(() => setIsPageReady(true), 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [meshcentralAgentId]);

  useEffect(() => {
    // terminalNonce builds the terminal again when it could not load (Retry button).
    void terminalNonce;
    if (!isPageReady) return undefined;

    let isDisposed = false;

    terminalReadyRef.current = (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);

      if (isDisposed) return null;

      const term = new Terminal({
        fontFamily: 'monospace',
        theme: { background: '#000000' },
        cursorBlink: true,
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      const container = containerRef.current;
      if (!container) {
        term.dispose();
        return null;
      }
      term.open(container);
      fit.fit();
      term.focus();
      termRef.current = term;
      fitRef.current = fit;

      const handleResize = () => {
        try {
          fit.fit();
        } catch {
          // xterm throws from `fit()` when the container has no layout yet (a resize observed mid-unmount, a hidden tab). The next resize re-fits.
        }
        if (tunnelRef.current && termRef.current) {
          tunnelRef.current.sendCtrl({ ctrlChannel: 102938, type: 'termsize', cols: term.cols, rows: term.rows });
        }
      };
      // The container, not the window: a docked side panel narrows the page
      // without the window changing size.
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
      const disposeData = term.onData((d: string) => tunnelRef.current?.sendBinary(new TextEncoder().encode(d)));

      cleanupRef.current = () => {
        resizeObserver.disconnect();
        disposeData.dispose();
        tunnelRef.current?.stop();
        term.dispose();
        termRef.current = null;
        fitRef.current = null;
      };
      return term;
    })();
    // The connection below reports a terminal that could not load, but may not be waiting for it yet.
    terminalReadyRef.current.catch(() => {});

    return () => {
      isDisposed = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [isPageReady, terminalNonce]);

  useEffect(() => {
    if (
      state === 3 &&
      shellType === 'powershell' &&
      hasReceivedData &&
      !powershellCommandSentRef.current &&
      tunnelRef.current
    ) {
      setTimeout(() => {
        // Still the connection whose output armed this: a drop inside the 100 ms would type it into nothing.
        if (tunnelRef.current?.isConnected() && !powershellCommandSentRef.current) {
          tunnelRef.current.sendBinary(new TextEncoder().encode(WINDOWS_POWERSHELL_CMD + '\r'));
          powershellCommandSentRef.current = true;
        }
      }, 100);
    }
  }, [state, shellType, hasReceivedData]);

  useEffect(() => {
    // retryNonce connects again after a failure (Retry button).
    void retryNonce;
    if (!isPageReady || !meshcentralAgentId) return undefined;

    let isDisposed = false;
    let control: MeshControlClient | undefined;
    let tunnel: MeshTunnel | undefined;
    (async () => {
      setConnecting(true);
      setFailed(false);
      try {
        control = new MeshControlClient();
        controlRef.current = control;
        const { authCookie } = await control.getAuthCookies();
        const term = await terminalReadyRef.current;
        if (isDisposed) return;
        if (!term) throw new Error('Terminal not initialized');
        tunnel = new MeshTunnel({
          authCookie,
          nodeId: meshcentralAgentId,
          protocol: 1,
          options: { cols: term.cols, rows: term.rows },
          getAuthCookie: () => controlRef.current?.getCachedAuthCookie() ?? null,
          onBeforeReconnect: async () => {
            try {
              const ctrl = controlRef.current;
              if (ctrl && !ctrl.isConnected()) {
                await ctrl.openSession();
              }
            } catch {
              // Best-effort warm-up: re-opening the control session here only saves the reconnect a round trip. The tunnel reconnects either way and re-opens the session itself if this failed.
            }
          },
          onData: data => {
            setHasReceivedData(true);
            if (typeof data === 'string') term.write(data);
            else term.write(new TextDecoder().decode(data));
          },
          onCtrlMessage: () => {},
          onConsoleMessage: msg => {
            if (msg) toastRef.current({ title: 'Remote Shell', description: msg, variant: 'default' });
          },
          onRequestPairing: async (relayId, tunnelKey) => {
            try {
              const ctrl = controlRef.current;
              if (!ctrl) return;
              // Before the await: with the control socket down, its authcookie reply sends this relay id.
              ctrl.sendRelayTunnel(tunnelKey, meshcentralAgentId, relayId, 1);
              await ctrl.openSession();
              const cookies = await ctrl.getAuthCookies();
              tunnelRef.current?.updateAuthCookie(cookies.authCookie);
            } catch {
              // The re-announce races the socket coming back. If it loses, the tunnel raises its own state change and the retry path above runs again — throwing out of a reconnect callback would strand the session instead.
            }
          },
          onStateChange: (s, tunnelKey) => {
            if (s === 0) controlRef.current?.forgetTunnel(tunnelKey);
            if (s === 1) {
              // A new connection is a new CMD: PowerShell mode types its start command again after its first output.
              powershellCommandSentRef.current = false;
              setHasReceivedData(false);
              // Back on the tab or online, a tunnel that gave up dials again by itself.
              setFailed(false);
            }
            setState(s);
          },
          onFailed: () => {
            setFailed(true);
            toastRef.current({
              title: 'Remote Shell failed',
              description: "Couldn't connect to the device. Check that it is online and try again.",
              variant: 'destructive',
            });
          },
        });
        tunnelRef.current = tunnel;
        try {
          await control.openSession();
        } catch {
          // The session is opened again by the tunnel if this failed; starting the tunnel is what matters here.
        }
        if (isDisposed) return;
        tunnel.start();
      } catch (e) {
        // Closing the control client on unmount rejects whatever it was waiting on.
        if (isDisposed) return;
        console.error('[RemoteShell] connection failed:', e);
        setFailed(true);
        toastRef.current({ title: 'Remote Shell failed', description: (e as Error).message, variant: 'destructive' });
      } finally {
        setConnecting(false);
      }
    })();
    return () => {
      isDisposed = true;
      controlRef.current = null;
      control?.close();
      tunnel?.stop();
    };
  }, [isPageReady, meshcentralAgentId, retryNonce]);

  const handleRetry = () => {
    // A terminal that loaded stays, with its output.
    if (!termRef.current) setTerminalNonce(n => n + 1);
    setRetryNonce(n => n + 1);
  };

  const handleBack = () => {
    tunnelRef.current?.stop();
    safeBackToDevice();
  };

  const shellLabel = shellType === 'powershell' ? 'PowerShell' : 'Terminal';

  if (!isDeviceLoading && missing) return <DeviceMissingPage title="Remote Shell" />;

  // Error state
  if (!isDeviceLoading && deviceError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-4 content-md:p-6">
        <div className="text-ods-error text-h4">Error: {deviceError}</div>
        <Button onClick={safeBackToDevices}>Back</Button>
      </div>
    );
  }

  // MeshCentral connection not usable: still installing (no agent id yet) or torn down.
  if (!isDeviceLoading && !meshcentralAgentId) {
    const copy = getMeshCentralBlockedCopy(meshcentralState, 'Remote shell');
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-4 content-md:p-6">
        <div className="text-ods-error text-h4">{copy.title}</div>
        <p className="text-ods-text-secondary">{copy.description}</p>
        <Button onClick={safeBackToDevice}>Back</Button>
      </div>
    );
  }

  // While the device is read the page draws itself: the device bar its own loading state, the terminal's frame.
  return (
    <LoadingWhen loading={isDeviceLoading}>
      <PageLayout
        title="Remote Shell"
        className="h-full px-4 pb-4 content-md:px-6 content-md:pb-6"
        contentClassName="flex flex-col"
        backButton={{
          label: 'Back',
          onClick: handleBack,
        }}
      >
        <RemoteShellDeviceBar
          title={deviceName || `Device ${deviceId}`}
          subtitle={`${shellLabel}${organizationName ? ` \u2022 ${organizationName}` : ''}`}
          status={<RemoteShellStatus state={state} connecting={connecting} failed={failed} />}
          onDisconnect={() => tunnelRef.current?.stop()}
          disconnectDisabled={state !== 3}
          onRetry={failed ? handleRetry : undefined}
        />

        {/* Terminal */}
        <div className="min-h-0 flex-1 pb-4">
          {/* oxlint-disable-next-line eslint-js/no-restricted-syntax -- the bars around a picture of another screen are black in every theme */}
          <div className="h-full overflow-hidden rounded-lg bg-black">
            <div ref={containerRef} className="h-full w-full p-2" />
          </div>
        </div>
      </PageLayout>
    </LoadingWhen>
  );
}
