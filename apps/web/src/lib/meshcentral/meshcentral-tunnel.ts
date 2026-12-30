import { getAccessTokenSync, isBearerAuthMode } from '../token-store';
import { buildWsUrl } from './meshcentral-config';
import { WebSocketManager } from './websocket-manager';

export type TunnelState = 0 | 1 | 2 | 3; // 0: stopped, 1: connecting, 2: open, 3: connected

export type TunnelOptions = {
  cols?: number;
  rows?: number;
  requireLogin?: boolean;
  // desktop-specific options can be added later (compression, etc.)
};

type TunnelCallbacks = {
  onData: (data: string | Uint8Array) => void;
  /** The agent's status line for this tunnel; `null` when the agent clears it. */
  onConsoleMessage?: (msg: string | null) => void;
  onStateChange?: (state: TunnelState, tunnelKey: string) => void;
  onBinaryData?: (data: Uint8Array) => void;
  onCtrlMessage?: (msg: Record<string, unknown>) => void;
  onRequestPairing?: (relayId: string, tunnelKey: string) => void;
  getAuthCookie?: () => string | null;
  onBeforeReconnect?: () => Promise<void>;
  /** Called once the relay stops redialling: the server refused a redial (`shouldReconnect`) or the attempts ran out. */
  onFailed?: () => void;
};

/** Characters of a relay nonce: the gateway takes 1-32 letters or digits. */
const NONCE_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const NONCE_LENGTH = 12;

/** A fresh relay nonce, `NONCE_LENGTH` lower-case letters and digits. */
export function createRelayNonce(): string {
  const bytes = new Uint8Array(NONCE_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, byte => NONCE_ALPHABET[byte % NONCE_ALPHABET.length]).join('');
}

export class MeshTunnel {
  /** Stable across redials, unlike the relay id. */
  readonly key = Math.random().toString(36).slice(2);
  private wsManager?: WebSocketManager;
  private state: TunnelState = 0;
  private id: string;
  private latencyTimer: ReturnType<typeof setInterval> | null = null;
  private isHandshakeComplete = false;
  private hasDialled = false;

  constructor(
    private params: {
      authCookie: string;
      nodeId: string;
      protocol?: number;
      options?: TunnelOptions;
      /**
       * Prefix of the relay id, `<requestId>.<p>` for a session opened under a
       * remote access approval: the gateway gate matches the
       * first token against the approval grant. The tunnel appends its own
       * nonce, a new one for every dial, so every relay of the session stays
       * unique.
       */
      relayIdPrefix?: string;
      /**
       * Whether a closed relay redials (default: always). A close it refuses
       * stops the relay (`onFailed`) instead of a token refresh and a redial.
       */
      shouldReconnect?: (event: CloseEvent) => boolean;
      /** Redials in a row without an answer from the device before the relay gives up (`onFailed`); default the manager's. */
      maxReconnectAttempts?: number;
    } & TunnelCallbacks,
  ) {
    this.id = this.createRelayId();
  }

  private createRelayId(): string {
    const nonce = createRelayNonce();
    return this.params.relayIdPrefix ? `${this.params.relayIdPrefix}.${nonce}` : nonce;
  }

  getRelayId(): string {
    return this.id;
  }

  start() {
    const protocol = this.params.protocol ?? 1;

    const buildUrl = () => {
      // One relay id per dial, as MeshCentral's own client does. The server pairs the two sockets that share an id, so a redial under the id of a relay that has just dropped can be matched with what is left of that relay instead of a fresh agent tunnel. The prefix is kept - it is what ties the relay to its approval.
      if (this.hasDialled) this.id = this.createRelayId();
      this.hasDialled = true;

      const qs = new URLSearchParams({
        browser: '1',
        p: String(protocol),
        nodeid: this.params.nodeId,
        id: this.id,
      });
      const cookie = this.params.getAuthCookie?.() ?? this.params.authCookie;
      if (cookie) qs.append('auth', cookie);

      let url = buildWsUrl(`/meshrelay.ashx?${qs.toString()}`);

      if (isBearerAuthMode()) {
        const token = getAccessTokenSync();
        if (token) url += `&authorization=${encodeURIComponent(token)}`;
      }

      return url;
    };

    this.setState(1);
    this.isHandshakeComplete = false;

    this.wsManager = new WebSocketManager({
      url: buildUrl,
      binaryType: 'arraybuffer',
      enableMessageQueue: true,
      refreshTokenBeforeReconnect: true,
      // MeshCentral opens the browser's socket whether or not the device answers, and closes it when the device does not.
      resetAttemptsOnOpen: false,
      ...(this.params.shouldReconnect && { shouldReconnect: this.params.shouldReconnect }),
      ...(this.params.maxReconnectAttempts !== undefined && { maxReconnectAttempts: this.params.maxReconnectAttempts }),
      onBeforeReconnect: async () => {
        try {
          await this.params.onBeforeReconnect?.();
        } catch {
          // The pre-reconnect hook is an opportunity (refresh a cookie, re-open the control session), not a precondition: the reconnect must happen either way, or the tunnel never comes back.
        }
      },

      onStateChange: wsState => {
        // Map WebSocketManager states to TunnelState
        if (wsState === 'connecting' || wsState === 'reconnecting') {
          this.setState(1);
          this.isHandshakeComplete = false;
        } else if (wsState === 'connected') {
          this.setState(2);
          // Ask caller to re-send pairing via control connection on reconnect
          try {
            this.params.onRequestPairing?.(this.id, this.key);
          } catch (e) {
            console.error('[MeshTunnel] Error calling onRequestPairing:', e);
          }
          this.initializeHandshake();
        } else if (wsState === 'disconnected' || wsState === 'failed') {
          this.setState(0);
          this.clearLatencyTimer();
          if (wsState === 'failed') this.params.onFailed?.();
        }
      },
      onOpen: () => {
        // noop
      },
      onMessage: e => this.onMessage(e),
      onError: () => {
        // noop
      },
      onClose: event => {
        this.clearLatencyTimer();
        // The close frame is the only record of why a relay went away: nothing on the server side reports it.
        console.warn('[MeshTunnel] Relay closed', {
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
          protocol,
          relayId: this.id,
          paired: this.isHandshakeComplete,
        });
      },
    });

    this.wsManager.connect();
  }

  private initializeHandshake() {
    this.sendCtrl({ ctrlChannel: 102938, type: 'rtt', time: Date.now() });
    this.clearLatencyTimer();
    this.latencyTimer = setInterval(() => {
      this.sendCtrl({ ctrlChannel: 102938, type: 'rtt', time: Date.now() });
    }, 10000);
  }

  private clearLatencyTimer() {
    if (this.latencyTimer) {
      clearInterval(this.latencyTimer);
      this.latencyTimer = null;
    }
  }

  stop() {
    this.clearLatencyTimer();

    try {
      if (this.wsManager?.isConnected()) {
        this.sendCtrl({ ctrlChannel: 102938, type: 'close' });
      }
    } catch (_error) {
      // noop
    }

    this.wsManager?.disconnect();
    this.wsManager = undefined;
    this.setState(0);
    this.isHandshakeComplete = false;
  }

  private onMessage(e: MessageEvent) {
    if (!this.isHandshakeComplete) {
      const data = e.data;
      if (data === 'c' || data === 'cr') {
        console.log('[MeshTunnel] Handshake received, sending protocol:', this.params.protocol);
        const options = this.params.options;
        if (options && (options.cols || options.rows || options.requireLogin)) {
          this.sendCtrl({ ...options, type: 'options', ctrlChannel: 102938 });
        }
        this.sendRaw(String(this.params.protocol ?? 1));
        this.setState(3);
        this.isHandshakeComplete = true;
        this.wsManager?.resetReconnectAttempts();
        return;
      }
      // During handshake, ignore other messages
      return;
    }

    if (typeof e.data === 'string') {
      const s = e.data as string;

      // Ignore empty messages
      if (s.length === 0) {
        return;
      }

      if (s[0] === '~') {
        this.params.onData(s.substring(1));
        return;
      }
      try {
        const j = JSON.parse(s);
        if (j && (j.ctrlChannel === 102938 || j.ctrlChannel === '102938')) {
          if (j.type === 'console' && this.params.onConsoleMessage) {
            this.params.onConsoleMessage(typeof j.msg === 'string' && j.msg ? j.msg : null);
          }
          if (j.type === 'ping') {
            this.sendCtrl({ ctrlChannel: 102938, type: 'pong' });
          }
          if (this.params.onCtrlMessage) {
            this.params.onCtrlMessage(j);
          }
          return;
        }
      } catch (_error) {
        // noop
      }

      // Pass non-empty string data to the handler
      this.params.onData(s);
    } else {
      const buf = new Uint8Array(e.data as ArrayBuffer);
      if (this.params.onBinaryData) {
        this.params.onBinaryData(buf);
      } else {
        this.params.onData(buf);
      }
    }
  }

  sendText(text: string) {
    // Send as text frame, not binary
    this.sendRaw(text);
  }

  sendCtrl(obj: unknown) {
    // The manager dials again for a message sent after it gave up: a terminal resize would restart a stopped relay.
    if (this.wsManager?.getState() === 'failed') return;
    try {
      const data = JSON.stringify(obj);
      this.wsManager?.send(data);
    } catch (error) {
      console.error('[MeshTunnel] Error sending control message:', error);
    }
  }

  private sendRaw(x: string | Uint8Array) {
    try {
      if (!this.wsManager?.isConnected()) {
        return;
      }

      if (typeof x === 'string') {
        // Send string as text frame (opcode=1)
        this.wsManager.send(x);
      } else {
        // Send binary as binary frame (opcode=2)
        this.wsManager.send(x.buffer as ArrayBuffer);
      }
    } catch (error) {
      console.error('[MeshTunnel] Error sending raw data:', error);
    }
  }

  sendBinary(x: Uint8Array) {
    this.sendRaw(x);
  }

  private setState(s: TunnelState) {
    if (this.state === s) return;
    this.state = s;
    this.params.onStateChange?.(s, this.key);
  }

  reconnect() {
    if (this.wsManager?.isConnected()) {
      return;
    }
    this.isHandshakeComplete = false;
    this.wsManager?.reconnect();
  }

  getState(): TunnelState {
    return this.state;
  }

  isConnected(): boolean {
    return this.state === 3;
  }

  updateAuthCookie(cookie: string) {
    this.params.authCookie = cookie;
  }
}
