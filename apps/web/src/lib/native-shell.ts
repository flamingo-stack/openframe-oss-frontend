/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/**
 * Typed access to the native shells' bridges. Each shell exposes its own:
 * `window.Capacitor.Plugins` on mobile (openframe-mobile IS Capacitor; this web
 * app deliberately has no Capacitor npm dependency, so all access goes through
 * these helpers) and `window.__OPENFRAME_SHELL__` on desktop (Tauri commands).
 *
 * Which shell we're in is `platform.ts`'s job. Every accessor here is gated on
 * the axis that actually owns the plugin: `isMobileShell()` for the phone-only
 * plugins, `isDesktopShell()` for the Tauri event transports, both for the
 * shared auth bridge.
 */

import type { PendingSsoIdentity } from './auth-api-client';
import { isAppShell, isDesktopShell, isMobileShell } from './platform';

/**
 * Default custom URL scheme the mobile shell completes its login on: the
 * gateway 302s the devTicket straight to it for authMobile=true logins, and it
 * is honoured verbatim because it is in `openframe.gateway.redirect.allowed-uris`.
 * Mobile registers it with the OS (CFBundleURLTypes / intent-filter) because its
 * ASWebAuthenticationSession matches on it. The desktop shell completes on its
 * own scheme instead (`DESKTOP_APP_SCHEME`, via the hand-off page).
 */
export const APP_SCHEME = 'com.openframe.app';

/**
 * The native bridge level this bundle needs; each mobile shell compiles in the level it provides.
 * The release copies it into the over-the-air manifest (`apps/mobile/scripts/ota-pack.mjs` reads
 * this exact line), and a shell below it keeps the bundle it has. Bridge additions stay optional
 * and probed, so raise it only when the bundle stops probing for a method it needs.
 */
export const REQUIRED_BRIDGE_LEVEL = 1;

/**
 * What the desktop shell's `start` rejects with when the browser part ends without a result, besides
 * `USER_CANCELED`: the `*_ERROR` strings in its lib.rs, which a web test reads.
 */
export const DESKTOP_LOGIN_ERROR = {
  /** No callback within the shell's login window (`DESKTOP_LOGIN_TIMEOUT_MS`). */
  TIMEOUT: 'LOGIN_TIMEOUT',
  /** A callback with no outcome on it: the hand-off page landed with nothing. */
  INCOMPLETE: 'LOGIN_INCOMPLETE',
} as const;

/** Biometry the device supports; `'none'` when biometric auth is unavailable. */
export type BiometryType = 'faceId' | 'touchId' | 'fingerprint' | 'face' | 'none';

/** The token set as the shells exchange it; an absent half is omitted, never nulled. */
export type NativeTokens = { accessToken?: string; refreshToken?: string };

/**
 * What the desktop shell's `start` resolves with: what the callback carried, without its ticket. The
 * shell redeems a session ticket itself and holds the pair until `setTokens` names its access token;
 * it keeps a signup ticket for `pendingSignup` / `completeSignup`. The `LoginOutcome` enum in its lib.rs.
 */
export type DesktopLoginOutcome =
  { outcome: 'session'; accessToken: string } | { outcome: 'signup' } | { outcome: 'error'; code: string };

/** `start`'s answer: the callback URL on mobile, the callback's outcome on desktop. */
export type NativeLoginStart = { callbackUrl: string } | DesktopLoginOutcome;

/**
 * What a Capacitor plugin's `addListener` hands back — a union on purpose: this
 * reads the document-start bridge shim (`window.Capacitor.Plugins.*`), NOT the
 * npm package's `registerPlugin` proxy whose types promise a Promise, and the
 * shim returns the handle synchronously. Normalize with Promise.resolve()
 * before chaining — calling .catch/.then on it directly crashes at boot on a
 * sync bridge.
 */
export type CapacitorListenerHandle =
  Promise<{ remove: () => Promise<void> | void }> | { remove: () => Promise<void> | void };

/**
 * The native error string a rejected Capacitor call carries as its `code`
 * (`CAPError.code`). Desktop rejections have none: the auth commands reject with
 * a bare string (`start`'s is normalized by `browserSignInError` in
 * native-login.ts), the updater and autostart ones with `{ kind, message }`. Read
 * it defensively — a generic failure has no code.
 */
export function nativeErrorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

/**
 * The auth bridge contract, implemented by BOTH shells. The four required
 * methods are the shared core; every optional one is shell-specific — the doc
 * on each says which shell means it, and callers must probe (`plugin.foo?.()`)
 * rather than assume. Mobile-only methods are also gated at their call sites
 * (`isMobileShell()`, or the shape of `start`'s answer); the optionality here
 * is what keeps a live-reload bundle safe against an older installed mobile
 * binary.
 */
export interface NativeAuthPlugin {
  /**
   * Runs the OAuth login in a browser. Mobile resolves with the final callback
   * URL; desktop with what that URL carried, its ticket kept in the shell
   * (`DesktopLoginOutcome`). Both shells end the flow on `callbackScheme`:
   * mobile runs a system browser (ASWebAuthenticationSession) that matches on
   * it, desktop opens the user's default browser and waits for the OS to deliver
   * the scheme URL. Desktop checks `callbackScheme` against the scheme it
   * registered, never the login URL's `redirectTo`, which is the shared-host
   * hand-off page there.
   *
   * Rejects with `USER_CANCELED` when the user backs out or a newer `start`
   * replaces it; desktop also with a `DESKTOP_LOGIN_ERROR`, as a bare string.
   */
  start(options: { url: string; callbackScheme: string }): Promise<NativeLoginStart>;
  /**
   * Desktop only: ends the login `start` is waiting on, which then rejects with `USER_CANCELED` —
   * the waiting screen's Cancel. Resolves false when nothing was waiting any more: the callback (or
   * the timeout) got there first. The browser tab cannot be closed from here; it is left behind.
   */
  cancel?(): Promise<boolean>;
  /**
   * Mobile only: performs the dev-ticket exchange over native HTTP (no CORS) and returns tokens from
   * response headers. The desktop shell redeems its tickets itself and never hands one to the page.
   */
  exchangeTicket?(options: { url: string }): Promise<NativeTokens>;
  /**
   * Desktop only: who the signup ticket the shell holds names (the auth server's pending identity).
   * Rejects when there is none, or when the server no longer knows it.
   */
  pendingSignup?(): Promise<PendingSsoIdentity>;
  /**
   * Desktop only: creates the organization for the identity the shell's signup ticket names and signs
   * it in, ending as `start` does: with the bearer, the pair held for `setTokens`. Rejects with the
   * gateway's own sentence (a taken domain) or with null.
   */
  completeSignup?(options: {
    tenantName: string;
    tenantDomain: string;
    attribution?: unknown;
  }): Promise<Extract<DesktopLoginOutcome, { outcome: 'session' }>>;
  /**
   * Native Sign in with Apple (ASAuthorizationController) — iOS-only, and
   * absent on binaries that predate it; callers must feature-check and fall
   * back to `start`. `nonce` is the SHA-256 hex of the raw nonce the JS side
   * generated (Apple embeds it into the identity token's `nonce` claim).
   * Rejects with USER_CANCELED when the user dismisses the sheet.
   */
  signInWithApple?(options: { nonce: string }): Promise<{
    identityToken: string;
    authorizationCode: string;
    firstName?: string;
    lastName?: string;
    email?: string;
  }>;
  /**
   * POSTs the Apple credential to the gateway's native-exchange endpoint over
   * native HTTP (same no-CORS rationale as exchangeTicket) and returns tokens
   * from the Access-Token / Refresh-Token response headers. Paired with
   * `signInWithApple`; same availability caveat.
   */
  exchangeApple?(options: { url: string; body: Record<string, string> }): Promise<
    NativeTokens & {
      /**
       * Present on shells that resolve every HTTP status instead of rejecting non-2xx. Absent on
       * older binaries, where a 4xx arrives as a rejection — callers must treat `undefined` as
       * "this shell cannot report status" and fall back rather than assume success.
       */
      status?: number;
      /** Raw response body, when the server sent one. JSON for the `{"error": …}` cases. */
      body?: string;
    }
  >;
  /**
   * Reads the stored tokens. When biometric login is enabled the shell gates
   * this behind a biometric prompt, so it may reject with `BIOMETRIC_CANCELED`
   * (user dismissed the prompt) or `BIOMETRIC_INVALIDATED` (enrollment changed —
   * the token is no longer decryptable). See native-biometrics.ts for handling.
   */
  getTokens(): Promise<NativeTokens>;
  /**
   * Desktop reads the access token alone, and stores only the session a sign-in of its own redeemed
   * for it: it rejects any other write.
   */
  setTokens(options: NativeTokens): Promise<void>;
  clearTokens(): Promise<void>;
  /**
   * Biometric login — MOBILE-only, and absent on mobile binaries that predate
   * the biometric effort. Access through native-biometrics.ts, which guards for
   * both.
   */
  isBiometricAvailable?(): Promise<{ available: boolean; biometryType: BiometryType }>;
  isBiometricLoginEnabled?(): Promise<{ enabled: boolean }>;
  /** Rejects: BIOMETRIC_UNAVAILABLE | NO_TOKENS | BIOMETRIC_CANCELED. */
  enableBiometricLogin?(): Promise<void>;
  /** Rejects: BIOMETRIC_CANCELED. */
  disableBiometricLogin?(): Promise<void>;
  /**
   * Shell-owned refresh (single-flight in the shell). Optional — shells that
   * implement it become the ONLY refresher: refresh tokens rotate, so the
   * webview must not race a shell-side refresher with its own /oauth/refresh.
   * Resolves with the stored tokens after the attempt (empty = session over);
   * rejects on transient failure. Implemented by the desktop (Tauri) shell and
   * both mobile plugins (openframe-mobile `TokenLifecycle.swift` /
   * `TokenLifecycle.java`); a mobile binary that predates its port keeps the
   * webview as the refresher, which is what the presence check is for.
   *
   * `rejectedAccessToken` is the bearer the gateway just refused. A shell that
   * reads it skips the rotation when its stored token already differs — a
   * rotation the shell ran on its own beat this call, and rotating again would
   * only spend another refresh token. The desktop shell reads it.
   */
  refreshTokens?(options?: { rejectedAccessToken?: string }): Promise<NativeTokens>;
  /**
   * Revoke the session at the gateway, for a shell that keeps the refresh token
   * to itself. Desktop only: its `getTokens`, `start`, `refreshTokens` and
   * token-update event all carry the access token alone, so this side has nothing
   * to put on the logout's `Refresh-Token` header. Resolves with whether the
   * gateway answered (`logoutAsync`'s contract).
   */
  revokeSession?(options?: { tenantId?: string }): Promise<boolean>;
  /**
   * Persist the hosts the web view knows in the shell, so shell-side
   * networking has a gateway without depending on webview localStorage.
   * `origin` is the login-learned tenant host (desktop: refresh + NATS; iOS:
   * the chat calls a notification action makes). `sharedOrigin` is the shared
   * auth host THIS side refreshes against, and is what iOS refreshes against
   * when the build carries no plist host — never the tenant host, whose gateway
   * may answer a header-based refresh without the rotated pair. Desktop ignores
   * `sharedOrigin`. `clientBundleVersion` is this bundle's version as
   * `X-OpenFrame-Client` reports it, so the mobile shell's own gateway calls
   * (notification actions) send the same header; older shells ignore it.
   * Optional; both shells. Rejects a non-https origin.
   */
  setTenantHost?(options: { origin: string; sharedOrigin?: string; clientBundleVersion?: string }): Promise<void>;
  /**
   * Shell-pushed token changes — the MOBILE transport (Capacitor's generated
   * per-plugin `addListener`; desktop delivers the same payload as a Tauri
   * event). Consumed through `onNativeTokenUpdate`, never directly.
   */
  addListener?(eventName: 'tokenUpdate', listenerFunc: (tokens: NativeTokens) => void): CapacitorListenerHandle;
  /**
   * Real safe-area insets from UIKit / WindowInsets — the WebView reports
   * env(safe-area-inset-*) as 0 in the shell. MOBILE-only: the desktop bridge
   * used to answer it with a zeros stub purely to satisfy this interface, and
   * doesn't implement it at all now that nothing off-mobile asks.
   */
  getSafeAreaInsets?(): Promise<{ top: number; bottom: number; left: number; right: number }>;
}

export type PushPermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied';

/** A notification sitting in the OS tray, as the plugin reports it. */
export interface DeliveredNotification {
  id?: string;
  data?: Record<string, unknown>;
}

/** Subset of @capacitor-firebase/messaging used by this app (plugin ships with the shell, not npm). */
export interface FirebaseMessagingPlugin {
  checkPermissions(): Promise<{ receive: PushPermissionState }>;
  requestPermissions(): Promise<{ receive: PushPermissionState }>;
  /** Registers with APNs/FCM and resolves the FCM registration token (both platforms). */
  getToken(): Promise<{ token: string }>;
  deleteToken(): Promise<void>;
  /** Fires when FCM first issues or later rotates the registration token. */
  addListener(eventName: 'tokenReceived', listenerFunc: (event: { token: string }) => void): CapacitorListenerHandle;
  /**
   * `notificationActionPerformed` fires on a tap; `notificationReceived` fires for a
   * push that arrives while the app is alive, including the data-only retraction push,
   * which carries no notification block and so renders nothing — it exists purely to
   * tell the client to clear a banner. One signature because this subset models only
   * `notification.data`, which both carry identically; split them if the tap event's
   * `actionId`/`inputValue` are ever needed.
   */
  addListener(
    eventName: 'notificationActionPerformed' | 'notificationReceived',
    listenerFunc: (event: { notification: { data?: Record<string, unknown> } }) => void,
  ): CapacitorListenerHandle;
  getDeliveredNotifications(): Promise<{ notifications: DeliveredNotification[] }>;
  /** Takes the objects `getDeliveredNotifications` returned, not ids. */
  removeDeliveredNotifications(options: { notifications: DeliveredNotification[] }): Promise<void>;
}

/** A picked file as the NativeFiles plugin returns it, before `mimeType` is normalized to `type`. */
export interface NativePickedFilePayload {
  path: string;
  name: string;
  mimeType: string;
  size: number;
}

/**
 * Subset of the shell's local NativeFiles plugin (openframe-mobile:
 * NativeFilesPlugin.swift / NativeFilesPlugin.java; ships with the shell, not
 * npm). Attachment bytes move through here instead of the WebView — native-files.ts
 * owns the reasons and is the only module that should call these.
 */
export interface NativeFilesPlugin {
  /** Resolves with an empty array when the user cancels. */
  pickFiles(options: { multiple?: boolean }): Promise<{ files: NativePickedFilePayload[] }>;
  /** Streams a picked file to a presigned URL; rejects on a non-2xx status. */
  uploadFile(options: { path: string; url: string; contentType?: string }): Promise<{ status: number }>;
  /**
   * Fetches natively, then saves (Android Downloads) or shares (iOS, and Android
   * below API 29) the result. `savedToDownloads` distinguishes the two: a share
   * sheet is its own confirmation, a silent save is not, and the caller has to
   * say so itself.
   */
  downloadFile(options: { url: string; fileName: string }): Promise<{ savedToDownloads: boolean }>;
}

/** Subset of @capacitor/splash-screen (plugin ships with the shell, not npm). */
export interface SplashScreenPlugin {
  hide(options?: { fadeOutDuration?: number }): Promise<void>;
  show(options?: { autoHide?: boolean }): Promise<void>;
}

/**
 * Subset of @capacitor/status-bar. Enum naming is counterintuitive: `'DARK'` =
 * light text/icons (for a dark status-bar background), `'LIGHT'` = dark text.
 */
export interface StatusBarPlugin {
  setStyle(options: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }): Promise<void>;
  setOverlaysWebView(options: { overlay: boolean }): Promise<void>;
}

/**
 * Subset of @capacitor/app. `backButton` is Android-only (hardware/gesture back);
 * iOS has no hardware back and uses the WKWebView edge-swipe instead.
 */
export interface AppPlugin {
  addListener(eventName: 'backButton', listenerFunc: (event: { canGoBack?: boolean }) => void): CapacitorListenerHandle;
  /**
   * Foreground/background transitions. The WebView's own `visibilitychange` is
   * unreliable for this on iOS — WKWebView does not consistently flip
   * `visibilityState` when the app is backgrounded — so anything that must run
   * on resume listens here instead.
   */
  addListener(
    eventName: 'appStateChange',
    listenerFunc: (state: { isActive: boolean }) => void,
  ): CapacitorListenerHandle;
  /** An address the OS opened the running app with: an `/open/` link, or a sign-in's return on the app's scheme. */
  addListener(eventName: 'appUrlOpen', listenerFunc: (event: { url: string }) => void): CapacitorListenerHandle;
  /** The address the app was last opened with, for as long as it runs. */
  getLaunchUrl(): Promise<{ url: string } | null | undefined>;
  /** `version` is the marketing version (`MARKETING_VERSION` / `versionName`), `build` the build number. */
  getInfo(): Promise<{ name: string; id: string; build: string; version: string }>;
  exitApp(): Promise<void>;
}

/**
 * Subset of @capacitor/keyboard. `keyboardHeight` is CSS px on both platforms:
 * iOS reports the keyboard frame in points, and the Android plugin divides the
 * `WindowInsets.Type.ime()` inset by display density before emitting.
 *
 * Consumed on iOS ONLY: the shell configures `resize: 'none'` (an iOS-only
 * knob), so there these events are the only notice the web layer gets that a
 * keyboard exists, while on Android Capacitor's own SystemBars plugin resizes
 * the WebView and the layout viewport reports it — see keyboard-inset.ts.
 */
export interface KeyboardPlugin {
  addListener(
    eventName: 'keyboardWillShow',
    listenerFunc: (info: { keyboardHeight: number }) => void,
  ): CapacitorListenerHandle;
  /** Hide carries no payload — iOS notifies with nil, Android with an empty object. */
  addListener(eventName: 'keyboardWillHide', listenerFunc: () => void): CapacitorListenerHandle;
}

/**
 * Subset of @capacitor/network, used because `navigator.onLine` in WKWebView lags
 * the OS by up to minutes — see `lib/connectivity.ts` for the device
 * measurements and why that matters to react-query.
 *
 * Payload fields are optional because they arrive from the bridge shim untyped.
 */
export interface NetworkPlugin {
  getStatus(): Promise<{ connected?: boolean; connectionType?: string }>;
  addListener(
    eventName: 'networkStatusChange',
    listenerFunc: (status: { connected?: boolean; connectionType?: string }) => void,
  ): CapacitorListenerHandle;
}

/**
 * What the mobile shell's over-the-air updater reports. A version is the `x.y.z` of the web
 * release a bundle was built from, never the store version. Nothing checks this shape where the
 * bridge answers, so read it through `native-update.ts`, which reads a missing or mistyped field
 * as empty.
 */
export interface NativeUpdateState {
  /** False on a binary that cannot update: no stamped built-in version, no shared host, or no env to copy. */
  enabled: boolean;
  /** The bundle the binary shipped with. */
  builtinVersion: string | null;
  /** The bridge level the shell compiled in, the other side of `REQUIRED_BRIDGE_LEVEL`. */
  bridgeLevel: number;
  /** The bundle this web view runs; null is the built-in one. */
  bootedVersion: string | null;
  /** The booted bundle is a downloaded one that has not reported ready yet. */
  trial: boolean;
  /** The downloaded bundle that last reported ready. */
  activeVersion: string | null;
  /** A downloaded, verified bundle the next cold start (or `applyPending`) boots. */
  pendingVersion: string | null;
}

/**
 * The mobile shells' local NativeUpdate plugin (`apps/mobile`: `NativeUpdatePlugin.swift` /
 * `NativeUpdatePlugin.java`, design in `apps/mobile/docs/ota.md`). The shell finds, verifies and
 * boots a bundle by itself; these four calls are all the bundle has to say. No method takes a
 * path or a URL: what runs is never this side's choice. Every store build before the updater has
 * none of it, so each method is optional and probed. Access through `native-update.ts`.
 */
export interface NativeUpdatePlugin {
  /**
   * This bundle works: a downloaded bundle on trial becomes the active one. The shell reverts a
   * bundle that never says so, after `MAX_TRIAL_ATTEMPTS` launches. A no-op from the built-in or
   * an already active bundle.
   */
  notifyReady?(): Promise<void>;
  getState?(): Promise<NativeUpdateState>;
  /**
   * Looks for a newer bundle now and resolves once the look has finished, download included
   * (seconds). Joins a check in flight, and answers from the current state when the last one
   * finished under a minute ago, unless that one left its download for later. Never rejects for a
   * network or verification failure.
   */
  check?(): Promise<NativeUpdateState>;
  /**
   * Swaps the running web view to the pending bundle and reloads it, so this document does not
   * outlive a success. Rejects with `NO_PENDING` when there is no pending bundle it can boot, or
   * when the shell could not record the switch (the bundle then stays pending), and on iOS with
   * `UNAVAILABLE` when there is no web view to reload.
   */
  applyPending?(): Promise<void>;
}

type TauriEventHandler = (event: { payload?: unknown }) => void;

/**
 * What the two shells inject onto `window`. Nothing here is guaranteed to exist:
 * the web bundle has none of it, and a shell binary that predates a plugin has
 * only some. Each accessor below narrows its own entry to the interface it
 * declares — this module is the one place where a bridge value is asserted, and
 * that is what makes every consumer of it typed.
 */
interface TauriEventApi {
  /** A string `target` is Tauri's `{ kind: 'AnyLabel', label }`. */
  listen(event: string, handler: TauriEventHandler, options?: { target: string }): Promise<unknown>;
}

interface TauriWebviewWindowApi {
  getCurrentWebviewWindow(): { label: string };
}

interface TauriCoreApi {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
}

interface ShellWindow {
  Capacitor?: { Plugins?: Record<string, unknown> };
  __OPENFRAME_SHELL__?: { nativeAuth?: unknown };
  __TAURI__?: { event?: TauriEventApi; core?: TauriCoreApi; webviewWindow?: TauriWebviewWindowApi };
}

function shellWindow(): ShellWindow | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as ShellWindow);
}

function capacitorPlugins(): Record<string, unknown> | undefined {
  return shellWindow()?.Capacitor?.Plugins;
}

/** The desktop shell's own namespace — Tauri commands, no Capacitor involved. */
function desktopShellBridge(): ShellWindow['__OPENFRAME_SHELL__'] {
  return shellWindow()?.__OPENFRAME_SHELL__;
}

/**
 * `listen` for the events the shell addresses to the window this document runs in.
 *
 * Tauri's `listen` with no target registers for the `Any` target, and an `Any`
 * listener receives an event whatever window `emit_to` names. Unscoped, a child
 * window on Windows and Linux received what the shell sends the main one: the
 * update offer, whose Update & Restart the shell refuses outside the main window,
 * notification clicks, and the token update the shell sends each window, once
 * per open window. A macOS child heard none of them either way: its `listen`,
 * like its `invoke`, arrives labelled `main`, so Tauri files it in the main webview.
 */
function tauriEventApi(): { listen(event: string, handler: TauriEventHandler): Promise<unknown> } | undefined {
  const tauri = shellWindow()?.__TAURI__;
  const api = tauri?.event;
  const windows = tauri?.webviewWindow;
  if (typeof api?.listen !== 'function' || typeof windows?.getCurrentWebviewWindow !== 'function') return undefined;
  const target = windows.getCurrentWebviewWindow().label;
  return { listen: (event, handler) => api.listen(event, handler, { target }) };
}

function tauriInvoke(): TauriCoreApi['invoke'] | undefined {
  const invoke = shellWindow()?.__TAURI__?.core?.invoke;
  return typeof invoke === 'function' ? invoke : undefined;
}

/**
 * The shared auth bridge: one interface, two implementations — mobile in
 * Swift/Java behind the real Capacitor bridge, desktop in Rust behind
 * `__OPENFRAME_SHELL__`. Dispatch on the shell rather than on which global
 * happens to exist; the desktop used to inject a fake `window.Capacitor` so a
 * single lookup could serve both, which is exactly the conflation the platform
 * split removed.
 */
export function nativeAuthPlugin(): NativeAuthPlugin | null {
  if (isDesktopShell()) return (desktopShellBridge()?.nativeAuth as NativeAuthPlugin | undefined) ?? null;
  if (isMobileShell()) return (capacitorPlugins()?.NativeAuth as NativeAuthPlugin | undefined) ?? null;
  return null;
}

/** Mobile-only. Also null until @capacitor-firebase/messaging is present in the shell — callers no-op. */
export function firebaseMessagingPlugin(): FirebaseMessagingPlugin | null {
  return isMobileShell()
    ? ((capacitorPlugins()?.FirebaseMessaging as FirebaseMessagingPlugin | undefined) ?? null)
    : null;
}

/** Mobile-only. Also null on shell binaries that predate the NativeFiles plugin — callers fall back to the web path. */
export function nativeFilesPlugin(): NativeFilesPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.NativeFiles as NativeFilesPlugin | undefined) ?? null) : null;
}

/** Mobile-only. Also null until @capacitor/splash-screen is present in the shell — callers no-op. */
export function splashScreenPlugin(): SplashScreenPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.SplashScreen as SplashScreenPlugin | undefined) ?? null) : null;
}

/** Mobile-only. Also null until @capacitor/status-bar is present in the shell — callers no-op. */
export function statusBarPlugin(): StatusBarPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.StatusBar as StatusBarPlugin | undefined) ?? null) : null;
}

/** Mobile-only. Also null until @capacitor/app is present in the shell — callers no-op. */
export function appPlugin(): AppPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.App as AppPlugin | undefined) ?? null) : null;
}

/**
 * Runs `callback` every time the mobile app comes back to the foreground, and
 * returns the unsubscribe. `appStateChange`, not `visibilitychange`: WKWebView
 * does not reliably flip `visibilityState` when the app is backgrounded. No-op
 * off mobile.
 *
 * The injected plugin proxy returns a bare handle from `addListener`, not the
 * Promise its type suggests (see native-back.ts), so both shapes are absorbed —
 * and an unsubscribe that lands before the handle does still removes it.
 */
export function onAppResume(callback: () => void, logTag: string): () => void {
  const app = appPlugin();
  if (!app) return () => {};
  let disposed = false;
  let remove: (() => void) | undefined;
  try {
    const registration = app.addListener('appStateChange', ({ isActive }) => {
      if (isActive) callback();
    });
    void Promise.resolve(registration)
      .then(handle => {
        remove = () => void handle.remove();
        if (disposed) remove();
      })
      .catch(error => console.error(`[${logTag}] appStateChange registration failed:`, error));
  } catch (error) {
    console.error(`[${logTag}] appStateChange registration threw:`, error);
  }
  return () => {
    disposed = true;
    remove?.();
  };
}

/** Mobile-only. Also null until @capacitor/keyboard is present in the shell — callers fall back to visualViewport. */
export function keyboardPlugin(): KeyboardPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.Keyboard as KeyboardPlugin | undefined) ?? null) : null;
}

/** Mobile-only. Also null on shell binaries that predate the plugin — callers fall back to `navigator.onLine`. */
export function networkPlugin(): NetworkPlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.Network as NetworkPlugin | undefined) ?? null) : null;
}

/** Mobile-only. Also null on every shell binary that predates the over-the-air updater — callers no-op. */
export function nativeUpdatePlugin(): NativeUpdatePlugin | null {
  return isMobileShell() ? ((capacitorPlugins()?.NativeUpdate as NativeUpdatePlugin | undefined) ?? null) : null;
}

/**
 * The hosting shell binary's own version — mobile `MARKETING_VERSION` / `versionName`, desktop
 * `tauri.conf.json` `version` via Tauri's built-in `plugin:app|version` (granted by `core:app:allow-version`).
 * Null on the web, and when the shell cannot say.
 */
export async function nativeShellVersion(): Promise<string | null> {
  try {
    if (isMobileShell()) return (await appPlugin()?.getInfo())?.version || null;
    if (isDesktopShell()) {
      const version = await tauriInvoke()?.('plugin:app|version');
      return typeof version === 'string' && version ? version : null;
    }
  } catch (error) {
    console.warn('[Native Shell] shell version unavailable:', error);
  }
  return null;
}

/**
 * Desktop only: maximize the main window (the OS's own maximize, not a
 * fullscreen space). Granted by `core:window:allow-maximize`; a shell binary
 * that predates the grant refuses it, and the window keeps its size.
 */
export async function maximizeDesktopWindow(): Promise<void> {
  if (!isDesktopShell()) return;
  try {
    await tauriInvoke()?.('plugin:window|maximize', { label: 'main' });
  } catch (error) {
    console.warn('[Native Shell] window maximize unavailable:', error);
  }
}

const TENANT_HOST_STORAGE_KEY = 'native:tenant-host-url';

/**
 * Tenant host the shell learned at login time: the OAuth callback lands on the
 * tenant's canonical host (resolved server-side from the tenant registry), so
 * one binary can serve any tenant without a build-time
 * NEXT_PUBLIC_TENANT_HOST_URL. localStorage survives shell restarts and is
 * synchronous, so the value is available to module-load-time readers.
 */
export function getStoredTenantHost(): string | null {
  if (!isAppShell()) return null;
  try {
    return window.localStorage.getItem(TENANT_HOST_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeTenantHost(origin: string): void {
  if (!isAppShell() || !origin) return;
  try {
    window.localStorage.setItem(TENANT_HOST_STORAGE_KEY, origin);
  } catch {
    // Best-effort: the next login learns the host again.
  }
}

/**
 * Subscribe to shell-pushed token changes. A shell that owns refresh rotates
 * tokens on its own schedule (the webview may be idle) and emits the full
 * token set after every change — including an empty set when the session is
 * over. Desktop delivers it as a Tauri event, both mobile shells as a plugin
 * event on the NativeAuth bridge. No-op on the web.
 */
export function onNativeTokenUpdate(callback: (tokens: NativeTokens) => void): void {
  if (isDesktopShell()) {
    const tauriEvent = tauriEventApi();
    if (!tauriEvent) return;
    void tauriEvent.listen('native-auth:token-update', event =>
      callback((event?.payload as NativeTokens | undefined) ?? {}),
    );
    return;
  }
  if (!isMobileShell()) return;
  // Nothing needs the handle: the subscription lives as long as the document.
  // The registration can fail either way the bridge answers — a synchronous
  // throw, or a rejected Promise — and neither may take token hydration down.
  const failed = (error: unknown) => console.error('[Native Shell] tokenUpdate listener registration failed:', error);
  try {
    void Promise.resolve(nativeAuthPlugin()?.addListener?.('tokenUpdate', tokens => callback(tokens ?? {}))).catch(
      failed,
    );
  } catch (error) {
    failed(error);
  }
}

/**
 * Subscribe to OS-notification clicks forwarded by the desktop shell's Rust
 * notification plane. Resolve what to open from the payload with
 * resolveNatsNotificationAction, which reads the envelope's `type`/`category`/`attributes`.
 * Desktop-only transport; mobile deep-links notification taps through FCM
 * instead (native-push.ts).
 *
 * Resolves `true` only once a listener is actually live. Callers must not open
 * the shell's click gate (takeNativeStartupNotificationClick) otherwise: the
 * gate makes the shell emit instead of parking, so opening it with nothing
 * listening drops every later click.
 */
export async function onNativeNotificationClick(callback: (payload: unknown) => void): Promise<boolean> {
  if (!isDesktopShell()) return false;
  const tauriEvent = tauriEventApi();
  if (!tauriEvent) return false;
  await tauriEvent.listen('notification:click', event => callback(event?.payload));
  return true;
}

/**
 * Signal the desktop shell that the notification:click listener is mounted,
 * and drain the click that happened before it existed — a click that
 * cold-starts the app fires while the OS is still launching us, long before
 * React runs. The shell parks that payload until this call and emits directly
 * from then on, so it must run exactly once, after onNativeNotificationClick
 * has resolved. Resolves null when nothing was parked.
 */
export async function takeNativeStartupNotificationClick(): Promise<unknown> {
  if (!isDesktopShell()) return null;
  const invoke = tauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke('take_pending_notification_click');
  } catch (error) {
    // The command itself cannot fail — it returns an Option, not a Result — so
    // a rejection means it never ran: an older shell that lacks it, or a
    // capability that does not grant it. Either way the gate stayed shut and
    // clicks are still parked, so null is the safe answer. Log it rather than
    // discard it: silently reporting "nothing parked" would hide a
    // misconfiguration that costs every startup-click for the session.
    console.error('[Native Shell] take_pending_notification_click failed:', error);
    return null;
  }
}

/**
 * An update the shell is offering. `releaseNotesUrl` is stamped into the
 * updater manifest by the desktop release workflow and is absent on manifests
 * published before that page existed — callers hide the link rather than
 * linking a 404.
 */
export interface DesktopUpdateAvailability {
  available: boolean;
  version?: string | null;
  notes?: string | null;
  releaseNotesUrl?: string | null;
  /**
   * Set when this install cannot apply the update where it runs (today only
   * `location`: a read-only mount on macOS). The UI shows why up front instead
   * of a button that would fail.
   */
  blocked?: DesktopUpdateError | null;
}

/**
 * Why an update failed, classified SHELL-side (updater.rs `classify`). The
 * plugin's error strings are not an interface — they wrap upstream errors and
 * change between releases — so the kind is what the UI switches on, and
 * `message` is shown verbatim as a detail line, never matched on.
 *
 * - `network` — could not reach the update server (retry)
 * - `signature` — the download failed verification (retry, then reinstall)
 * - `disk` — the disk is actually full (free space, retry)
 * - `permission` — macOS: the administrator prompt to replace the app was refused (retry and approve)
 * - `security` — Windows: writing the installer was refused, most often by security software (ask IT, retry)
 * - `location` — macOS: the app runs from the DMG, a translocated copy or another volume (move it to Applications)
 * - `unavailable` — no artifact for this platform, or a malformed manifest
 * - `busy` — an apply is already running; this call owns nothing
 * - `gone` — no longer offered; the silent startup update already took it
 * - `unknown` — anything else, including IO failures none of the above explain
 */
export type DesktopUpdateErrorKind =
  | 'network'
  | 'signature'
  | 'disk'
  | 'permission'
  | 'security'
  | 'location'
  | 'unavailable'
  | 'busy'
  | 'gone'
  | 'unknown';

export interface DesktopUpdateError {
  kind: DesktopUpdateErrorKind;
  message: string;
}

export interface DesktopUpdateProgress {
  /** Bytes downloaded so far — already cumulative, the shell does the summing. */
  downloaded: number;
  /** Absent when the download carried no `Content-Length` — render indeterminate. */
  total?: number | null;
}

/**
 * Shape a rejected updater command back into a typed error. Tauri serializes a
 * command's `Err` payload as-is, so a real `UpdateError` arrives as the object
 * below — but a rejection can ALSO come from the IPC layer itself (an older
 * shell binary that lacks the command), which arrives as a bare string. Both
 * have to end up as something the UI can render.
 */
function asDesktopUpdateError(error: unknown): DesktopUpdateError {
  const kind = (error as DesktopUpdateError | null)?.kind;
  if (typeof kind === 'string') return error as DesktopUpdateError;
  return { kind: 'unknown', message: String((error as Error)?.message ?? error) };
}

/**
 * Ask the shell whether an update is waiting. Request/response on purpose: the
 * shell also EMITS `update:available` from its background poll, but an event
 * fired before this document mounted its listener is simply gone — so the
 * startup answer has to be pulled, not awaited.
 *
 * Null outside the desktop shell, and on a desktop binary that predates the
 * command. Rejects with a {@link DesktopUpdateError} if the check itself failed
 * (offline, unreachable manifest), which callers treat as "don't know" rather
 * than "no update".
 */
export async function checkDesktopUpdate(): Promise<DesktopUpdateAvailability | null> {
  if (!isDesktopShell()) return null;
  const invoke = tauriInvoke();
  if (!invoke) return null;
  try {
    return (await invoke('update_check')) as DesktopUpdateAvailability | null;
  } catch (error) {
    throw asDesktopUpdateError(error);
  }
}

/**
 * Download and install, then restart into the new version. Resolves only if the
 * restart somehow does not happen — on success the process is replaced, so
 * callers should treat the pending state as terminal and let the error path be
 * the only way back.
 */
export async function applyDesktopUpdate(): Promise<void> {
  if (!isDesktopShell()) return;
  const invoke = tauriInvoke();
  if (!invoke) return;
  try {
    await invoke('update_apply_now');
  } catch (error) {
    throw asDesktopUpdateError(error);
  }
}

/**
 * Subscribe to a Tauri event on the desktop shell. Resolves false when there is
 * no transport — not a shell, or `withGlobalTauri` off — so callers can tell
 * "nothing will ever arrive" from "nothing has arrived yet".
 */
async function listenDesktop<TPayload>(event: string, callback: (payload: TPayload) => void): Promise<boolean> {
  if (!isDesktopShell()) return false;
  const tauriEvent = tauriEventApi();
  if (!tauriEvent) return false;
  // The one assertion for this transport: the shell's event payloads are JSON the
  // bridge cannot describe, so each caller declares the shape it subscribed for.
  await tauriEvent.listen(event, e => callback(e?.payload as TPayload));
  return true;
}

/** A release published while the app was already running (shell's 45-min poll). */
export function onDesktopUpdateAvailable(
  callback: (availability: DesktopUpdateAvailability) => void,
): Promise<boolean> {
  return listenDesktop('update:available', callback);
}

/** Download progress, throttled shell-side to one frame per 200ms. */
export function onDesktopUpdateProgress(callback: (progress: DesktopUpdateProgress) => void): Promise<boolean> {
  return listenDesktop('update:progress', callback);
}

/**
 * The download finished and the installer is running. A distinct phase because
 * it is its own wait — a whole NSIS run on Windows — and because the throttled
 * progress stream never quite reaches the end, so without it the bar would hang
 * a hair short of full for the length of the install.
 */
export function onDesktopUpdateInstalling(callback: () => void): Promise<boolean> {
  return listenDesktop('update:installing', () => callback());
}

/**
 * Apply failures, as classified by the shell. Also delivered as the rejection
 * of {@link applyDesktopUpdate}; this event additionally covers an apply the
 * webview did not start.
 */
export function onDesktopUpdateError(callback: (error: DesktopUpdateError) => void): Promise<boolean> {
  return listenDesktop('update:error', callback);
}

/**
 * The open links this phone app took, for as long as its WebView lives. A reloaded page asks for the launch URL again,
 * and gets the address that started the app (Android) or the latest one (iOS), taken or not.
 */
const TAKEN_LINKS_KEY = 'of_taken_links';
/** Only the launch address is ever looked up: the first link of the session on Android, the latest on iOS. */
const TAKEN_LINKS_MAX = 10;

function takenLinks(): string[] {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(TAKEN_LINKS_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter(link => typeof link === 'string') : [];
  } catch {
    return [];
  }
}

function rememberTaken(url: string): void {
  const [first = url, ...later] = takenLinks();
  const taken = [...new Set([first, ...later.filter(link => link !== url).slice(2 - TAKEN_LINKS_MAX), url])];
  try {
    window.sessionStorage.setItem(TAKEN_LINKS_KEY, JSON.stringify(taken));
  } catch {
    // Storage that is full or refused: the link is still followed, and at worst a reload follows it once more.
  }
}

/** Takes in an address the app was opened with, and answers whether it was a link that asks for something. */
type ReceiveAppLink = (address: string) => boolean;

/** The desktop shell's link commands and event: `apps/desktop/src-tauri/src/pending_link.rs`. */
async function receiveDesktopAppLinks(receive: ReceiveAppLink): Promise<void> {
  const invoke = tauriInvoke();
  if (!invoke) return;
  const takeOne = async () => {
    try {
      const address = await invoke('pending_app_link');
      if (typeof address !== 'string') return;
      receive(address);
      // Only now: a page that reloads before it kept the link still finds it.
      await invoke('clear_pending_app_link', { link: address });
    } catch (error) {
      // A misconfigured capability: the link stays with the shell for the next take.
      console.error('[Native Shell] pending_app_link failed:', error);
    }
  };
  // One at a time: a second look before the first one's clear would hand the same link over twice.
  let taking = Promise.resolve();
  const takeHeld = () => (taking = taking.then(takeOne));
  try {
    await listenDesktop('app-link:received', () => void takeHeld());
  } catch (error) {
    console.error('[Native Shell] app link listener failed:', error);
  }
  // After the listener, so a link that lands in between is taken by one of the two.
  await takeHeld();
}

/** A phone: the OS gives the app every `/open/` link it claims, by event while it runs and as its launch URL. */
async function receivePhoneAppLinks(receive: ReceiveAppLink): Promise<void> {
  const app = appPlugin();
  if (!app) return;
  // The phone hands over every address the app was opened with, a sign-in return and its ticket included: only a link is
  // remembered.
  const take = (url: string) => {
    if (receive(url)) rememberTaken(url);
  };
  void app.addListener('appUrlOpen', ({ url }) => take(url));
  try {
    const launch = await app.getLaunchUrl();
    if (launch?.url && !takenLinks().includes(launch.url)) take(launch.url);
  } catch (error) {
    console.error('[Native Shell] getLaunchUrl failed:', error);
  }
}

/**
 * Hands over every open link the shell was opened with, the one that started the app and those that come while it runs.
 * Resolves once the first is in.
 */
export async function receiveShellAppLinks(receive: ReceiveAppLink): Promise<void> {
  if (isDesktopShell()) await receiveDesktopAppLinks(receive);
  else if (isMobileShell()) await receivePhoneAppLinks(receive);
}

/**
 * Why a local agent install did not happen, classified SHELL-side
 * (installer.rs). `message` is for the log; the kind is what the UI acts on.
 *
 * - `cancelled` — the user declined the shell's confirmation or the administrator
 *   prompt (offer again)
 * - `failed` — the command ran and exited non-zero, or the launcher failed;
 *   the install log has the installer's own words
 * - `busy` — an install is already running; this call owns nothing
 * - `unsupported` — this shell cannot run an installer on this platform
 * - `unavailable` — our own precondition failed (wrong window, a value the shell
 *   refused, no workspace host it may install from)
 * - `io` — the run could not be set up or started
 * - `unknown` — a rejection from the IPC layer itself (an older shell binary)
 */
export type AgentInstallErrorKind = 'cancelled' | 'failed' | 'busy' | 'unsupported' | 'unavailable' | 'io' | 'unknown';

export interface AgentInstallError {
  kind: AgentInstallErrorKind;
  message: string;
}

/** How a local agent install ended (shell event `agent-install:done`). */
export interface AgentInstallDone {
  success: boolean;
  /** The command's own exit code, when it ran at all. */
  exitCode?: number | null;
  error?: AgentInstallError | null;
}

function asAgentInstallError(error: unknown): AgentInstallError {
  const kind = (error as AgentInstallError | null)?.kind;
  if (typeof kind === 'string') return error as AgentInstallError;
  return { kind: 'unknown', message: String((error as Error)?.message ?? error) };
}

/**
 * Whether "Deploy on this Device" has anything to run the installer with: the
 * desktop shell, with its IPC in reach. The web and the phone have no way to
 * run a command on the machine they are on.
 */
export function canInstallAgentLocally(): boolean {
  return isDesktopShell() && tauriInvoke() !== undefined;
}

/**
 * What the shell needs from the page to install the agent. No command and no
 * host: a string from the webview running behind the administrator prompt would
 * hand that prompt to any script in the page, so the shell writes the command
 * itself, the same text `buildInstallCommand` offers to copy (a shared fixture,
 * `install-command.json`, pins the two), against the tenant it learned at login.
 */
export interface AgentInstallRequest {
  orgId: string;
  initialKey: string;
  logKey?: string;
  userId?: string;
}

/**
 * Install the agent on this machine with administrator rights, behind a native
 * confirmation naming the tenant and the OS's own elevation prompt. Resolves once
 * the call is accepted, before either has been answered - the output then
 * arrives through {@link onLocalAgentInstallOutput} and the outcome through
 * {@link onLocalAgentInstallDone}. Rejects with an {@link AgentInstallError} when
 * the run could not even start.
 */
export async function startLocalAgentInstall(request: AgentInstallRequest): Promise<void> {
  const invoke = tauriInvoke();
  if (!isDesktopShell() || !invoke) {
    throw { kind: 'unsupported', message: 'not running in the desktop shell' } satisfies AgentInstallError;
  }
  try {
    await invoke('agent_install_start', { request });
  } catch (error) {
    throw asAgentInstallError(error);
  }
}

/** Lines the installer printed, in order, batched per 200ms by the shell. */
export function onLocalAgentInstallOutput(callback: (lines: string[]) => void): Promise<boolean> {
  return listenDesktop<{ lines: string[] }>('agent-install:output', event => callback(event.lines));
}

/** The run is over - success, or why not. */
export function onLocalAgentInstallDone(callback: (done: AgentInstallDone) => void): Promise<boolean> {
  return listenDesktop('agent-install:done', callback);
}

/**
 * The current fullscreen element across both halves of the Fullscreen API. The
 * shell's deployment target is iOS 15.0 and WebKit only went unprefixed in 16.4,
 * so 15.4–16.3 expose `webkitFullscreenElement` alone. (media-chrome — what the
 * Mux player is built on — probes the same pair.)
 */
function fullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Android only: the software keyboard is up and has taken the navigation-bar
 * band out of the WebView. Capacitor's Android core pads the WebView's parent
 * by the `ime()` inset for as long as the keyboard shows (see
 * keyboard-inset.ts), and that inset spans the navigation bar — the IME window
 * is drawn behind it — so the resized WebView ends ABOVE the navigation band
 * and no longer contains it. Publishing the band anyway reserves space the page
 * cannot reach: the core `MobileBottomActions` bar (`.fixed.bottom-0` in
 * globals.css) sat on top of the keyboard with a nav-bar-sized strip of dead
 * space under its buttons.
 *
 * iOS is deliberately untouched. WKWebView keeps its frame there, so the
 * home-indicator band is still inside the viewport — merely covered — and a
 * `fixed` bottom bar is behind the keyboard entirely, where its padding is
 * moot.
 */
let keyboardCoversBottomInset = false;

/**
 * Set by the keyboard listener in keyboard-inset.ts. It routes through this
 * module rather than writing `--native-safe-bottom` itself because
 * `initNativeChrome` republishes all four insets on every `resize` — and on
 * Android the keyboard IS a resize, so an outside write would be clobbered by
 * that handler's trailing read 350ms later. The read stays authoritative; this
 * only decides what it publishes for the bottom edge.
 */
export function setKeyboardCoversBottomInset(covered: boolean): void {
  if (covered === keyboardCoversBottomInset) return;
  keyboardCoversBottomInset = covered;
  void applyNativeSafeAreas();
}

/**
 * Publish the native safe-area insets as CSS variables consumed by the
 * mobile-scoped rules in globals.css
 * (`--native-safe-top/-bottom/-left/-right`). All four are set so landscape and
 * notch/home-indicator edges are honored, not just the portrait status bar.
 *
 * Mobile-only: a notch/home-indicator inset is a phone concept, and the desktop
 * shell only answers this call with a zeros stub.
 */
export async function applyNativeSafeAreas(): Promise<void> {
  if (!isMobileShell()) return;
  // Never publish insets while an element is fullscreen. Capacitor turns on
  // WKWebView element fullscreen (`isElementFullscreenEnabled`), which is the path
  // the Mux player's fullscreen button takes, and both shells hide their system
  // bars to service it — so whatever a shell measures there is about the fullscreen
  // presentation, not the app chrome, and iOS measured 0 on all four edges until
  // the shell's fullscreen fix. A zero published while fullscreen is what sticks:
  // the app chrome comes back sitting under the notch. Nothing needs the values
  // meanwhile — the fullscreen element renders in the top layer, above the
  // safe-area band. iOS now measures the WINDOW and reports the true insets
  // throughout, so there the guard is belt and braces; Android still reads the
  // activity's `WindowInsets`, which the hidden system bars do move.
  //
  // This is NOT a defense against the iOS fullscreen-EXIT bug, which no JS can
  // reach: WebKit hands the web view back with its scroll view's
  // `contentInsetAdjustmentBehavior` reset, so the layout viewport loses the safe
  // area while the insets still report it, and everything pads twice. Repaired in
  // the shell (openframe-mobile `MainViewController`), not here.
  if (fullscreenElement()) return;
  try {
    const insets = await nativeAuthPlugin()?.getSafeAreaInsets?.();
    if (!insets) return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--native-safe-top', `${insets.top}px`);
    // Suppressed while the keyboard holds the bottom band — see above.
    rootStyle.setProperty('--native-safe-bottom', `${keyboardCoversBottomInset ? 0 : insets.bottom}px`);
    rootStyle.setProperty('--native-safe-left', `${insets.left}px`);
    rootStyle.setProperty('--native-safe-right', `${insets.right}px`);
  } catch (error) {
    console.warn('[Native Shell] safe-area inset lookup failed:', error);
  }
}

/**
 * Hide the launch splash once the shell is interactive. The splash is configured
 * launchAutoHide:false, so nothing hides it until this runs — call it after token
 * hydration settles so it also covers a cold-start biometric unlock prompt.
 * No-op off mobile / in shells without the plugin.
 */
export async function hideSplashScreen(): Promise<void> {
  try {
    await splashScreenPlugin()?.hide({ fadeOutDuration: 200 });
  } catch (error) {
    console.warn('[Native Shell] splash hide failed:', error);
  }
}

/**
 * Configure the status bar for the dark app chrome: overlay the WebView (so the
 * viewport-fit=cover content + the opaque --native-safe-top band draw under it)
 * with light content legible on that band. No-op off mobile / in shells without
 * the plugin.
 */
export async function initNativeStatusBar(): Promise<void> {
  const statusBar = statusBarPlugin();
  if (!statusBar) return;
  try {
    await statusBar.setOverlaysWebView({ overlay: true });
    await statusBar.setStyle({ style: 'DARK' });
  } catch (error) {
    console.warn('[Native Shell] status bar setup failed:', error);
  }
}

// The insets change on rotation; register the refresh listener once however
// many times initNativeChrome is invoked (React strict-mode / remounts).
let safeAreaRefreshHooked = false;

/**
 * Mobile launch chrome, run once on shell startup: set the status bar to overlay
 * with light content, THEN publish the safe-area insets (on Android the top inset
 * only becomes the status-bar height once the bar overlays the WebView).
 */
export async function initNativeChrome(): Promise<void> {
  await initNativeStatusBar();
  await applyNativeSafeAreas();
  if (!safeAreaRefreshHooked) {
    safeAreaRefreshHooked = true;
    // Rotation resizes the WebView and swaps which edges carry insets. iOS can
    // still report the pre-rotation safeAreaInsets in the same frame as the
    // resize event, so take a trailing read once the transition settles.
    const refresh = () => {
      void applyNativeSafeAreas();
      window.setTimeout(() => void applyNativeSafeAreas(), 350);
    };
    window.addEventListener('resize', refresh);
    // Leaving element fullscreen is a transition `resize` cannot be relied on to
    // cover: the viewport comes back the size it already was. (iOS does fire one
    // anyway — measured on 26.5 — but it is the same size, so it is a courtesy,
    // not a contract.) Without this the insets `applyNativeSafeAreas` skipped
    // during fullscreen would never be republished. Both spellings — see
    // `fullscreenElement`.
    document.addEventListener('fullscreenchange', refresh);
    document.addEventListener('webkitfullscreenchange', refresh);
  }
}
