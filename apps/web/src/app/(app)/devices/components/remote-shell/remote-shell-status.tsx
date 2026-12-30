import type { TunnelState } from '@/lib/meshcentral/meshcentral-tunnel';

interface RemoteShellStatusProps {
  state: TunnelState;
  connecting: boolean;
  /** Nothing dials any more; wins over the tunnel's state. */
  failed: boolean;
}

const STATE_TEXT: Record<TunnelState, string> = { 0: 'Idle', 1: 'Connecting', 2: 'Open', 3: 'Connected' };

/** The remote shell's connection, in words, for its device bar. */
export function RemoteShellStatus({ state, connecting, failed }: RemoteShellStatusProps) {
  const color = failed ? 'text-ods-error' : state === 3 ? 'text-ods-success' : 'text-ods-text-secondary';
  return (
    <span role="status" className={`text-h6 ${color}`}>
      {failed ? 'Connection failed' : STATE_TEXT[state]}
      {connecting ? '\u2026' : ''}
    </span>
  );
}
