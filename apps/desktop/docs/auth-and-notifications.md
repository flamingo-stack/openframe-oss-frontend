# Auth and notifications

Two things the shell owns rather than the webview: the **session** (token custody
and refresh) and the **background notification plane** (a Rust-owned NATS
connection that outlives the webview's idle state).

## Why the shell owns them

Moving the webview's whole NATS connection into Rust — one connection owned by
the shell, consumed over IPC — was considered and rejected. The frontend's
realtime goes through a shared `NatsProvider` (notification drawer, dialog
chunks, assistant streams, connection status); putting that behind IPC means a
transport abstraction in the shared core library and regression-testing every
realtime flow, to gain background delivery for streams nothing consumes while
hidden. A localhost NATS proxy was rejected too: the webview still owns the
protocol session, so it dies with the webview anyway.

Instead the planes are split. The webview keeps its interactive connection, which
is idle-tolerant by design — the same as a throttled browser tab. The shell owns
what must survive idle:

1. **Tokens.** This is a correctness requirement, not just resilience. Refresh
   tokens rotate, so the moment the shell holds any long-lived authenticated
   connection there must be exactly **one** refresher. Two independent refreshers
   sharing a refresh token invalidate each other, producing random logouts.
2. **A second NATS connection for OS notifications**, mirroring the mobile
   architecture where the webview connection is the interactive plane and the
   push service is the background plane.

## Token lifecycle (`src-tauri/src/tokens.rs`)

- **Custody.** `tokens.json` in the app config directory, written owner-only via a
  temp-file rename so a concurrent reader never sees a half-written file. A torn
  read would deserialize as "no session" and tear down the notification
  subscription.
- **Freshness.** The access token's JWT claims are decoded without signature
  verification — they are scheduling hints about our own token, nothing more. A
  refresh is due when a refresh token exists and the access token is missing or
  within 120 seconds of the end of its life. The life is the token's own
  `exp - iat` (two readings of the gateway's clock), counted from the moment the
  token arrived — recorded by a rotation, and by the webview's `setTokens` when
  the access token is new — on a clock that keeps counting through sleep
  (`CLOCK_MONOTONIC` on macOS, `CLOCK_BOOTTIME` on Linux, `Instant` on
  Windows). The device's wall clock is not consulted, so a machine whose clock
  is wrong rotates on the same cadence as one whose clock is right: judging
  `exp` against a wall clock that ran behind kept presenting a token the gateway
  had already expired. After a
  restart there is no receipt; the token is judged by `exp` against the wall
  clock instead, plus one guard — an `iat` ahead of the device's now proves the
  clock is behind and rotates once. (The device agent refreshes once at start;
  the shell does not, because each launch would then spend a rotation, and the
  residual — a clock behind by less than the token's age — is recovered by the
  first 401, which the rejected-token handoff below keeps to one rotation.) The
  120-second margin is squeezed from both sides: it must span several poll ticks
  (App Nap coalesces a hidden app's timers, and a margin the poll can skip
  entirely lets the access token die), yet stay a small fraction of the token's
  900-second life, because every rotation is a chance to lose the session — see
  the hazard note below.
- **Refresh.** `POST {base}/oauth/refresh` with the `Refresh-Token` header;
  rotated tokens come back on the `Access-Token`/`Refresh-Token` response
  headers. `tenantId` is omitted — the gateway resolves the tenant from the token.
  Base resolution is the shared auth host, falling back to the learned tenant
  host.
- **Single-flight.** A mutex serializes refreshes, and every write to
  `tokens.json` takes it — including the webview's `setTokens`, which would
  otherwise be able to land a read-merge-write on top of a rotation that
  completed in between and restore a spent refresh token.
- **Retries, and what may not be retried.** A refresh is not idempotent, so the
  four failure modes are kept apart: *unreached* (DNS, connect, TLS — the
  gateway never saw it) is retried after 1s and 3s; *rejected* (401/403) is final
  on the first answer, since re-presenting the same token cannot change it;
  *unknown* (a broken or timed-out response, a 200 with no token headers) is not
  retried on the spot, because a retry on the heels of the lost POST can be
  rotated over by it: callers are held, and the shell re-presents it 35 seconds
  after the send instead (see the note below); and an
  *answered error* (any other answer: the gateway's 502/503 for an auth server
  it could not use, a 429, a 5xx) is not retried within the refresh either. A
  rotation is still not ruled out behind one (a front end's 5xx can sit in front
  of a gateway that finished), so the shell re-presents it the same way, but the
  attempt has settled and nothing is still being served that a caller could
  race, so no caller is held. Classed as unknown, an answered error refused
  every caller while the hold ran, the Retry on the webview's "can't verify your
  session" screen included. A fifth, *gone* (410), is settled by the gateway's
  routing filter before anything can rotate, so it is neither a rejection nor an
  unknown — see **Tenant gone**.
- **Outcome contract**, consumed by the frontend's delegation: rotated → tokens;
  session over (rejected, or a rotation that could not be written to disk) →
  tokens cleared, empty set returned; unreached/answered error/unknown → error, stored
  tokens kept. The `refreshTokens` command takes the access token the webview says the
  gateway refused (`rejectedAccessToken`) and dampens against that, not against
  the stored token: if the store already holds a different one, a rotation
  already happened and the stored tokens are the answer, without a request. A
  failure *rejects*, which the frontend's `executeRefresh` maps to `transient`
  (fail the one request, keep the session); only a resolve with no access token
  is `terminal` and reaches `forceLogout`, which deletes a refresh token that is
  good for days. (It used to resolve with the stored tokens, which the frontend
  reads as `refreshed`: the retry carried the same rejected bearer and rotated
  again.) Deciding a session is over stays here, where custody is.
- **Tenant gone.** The shared gateway answers every path of a deleted tenant
  with a 410 and its HTML error page; a tenant service's own 410 is JSON and is
  not the tenant being deleted (the web app draws the same line). Nothing a
  retry does changes that page, so the shell stops: the page in answer to a
  refresh (possible only on the tenant-host fallback — the shared host looks the
  tenant up through the authorization record, which offboarding deletes, and so
  answers 401) or to a plain-HTTP probe marks the tenant gone. While gone, no
  rotation is attempted (the poll, `refresh_soon` and the delegated refresh all
  stand down), NATS redials no sooner than every five minutes and its auth
  callback parks, and a probe on the device agent's schedule (60s doubling to
  30 min) looks for the tenant to answer again — any routed answer, not only a
  2xx, since a stale bearer cannot earn one. The NATS fork reports a refused
  upgrade as a plain IO failure with the status only in its error text, so the
  connector's failed-dial count (five in a row, which only non-auth failures
  accumulate) is what triggers the first probe. Cleared by a sign-out, a new
  session's tokens, a tenant change, or a probe that finds the gateway routing.
  The webview detects 410 on its own requests; no bridge event carries this.
- **Background loop.** A 30-second freshness poll rather than a scheduled timer.
  It backs off while refreshes keep failing, up to 16× the interval. Note that it
  does *not* self-heal across sleep, contrary to what this file used to say:
  `tokio::time::sleep` runs on `Instant`, which is `CLOCK_UPTIME_RAW` on macOS
  and stops while the machine is out, so on a laptop cycling through maintenance
  DarkWake a single tick can take over an hour of wall clock. Freshness itself is
  decided on a clock that counts sleep, so a late tick still refreshes correctly.
- **Wake and window-show.** macOS `NSWorkspaceDidWakeNotification`
  (`macos_wake.rs`) and showing the main window both nudge a refresh. A machine
  that slept through the access token's whole life comes back with every overdue
  timer firing at once, the webview's among them; getting ahead of that is
  cheaper than letting its first 401 drive the recovery. Neither covers much on
  its own — measured over six days of logs, wake fired five times and window-show
  once — and `NSWorkspaceDidWakeNotification` is not posted for DarkWake at all.
- **Wake settling.** `spawn_wake_watch` detects resume by watching the wall clock
  run ahead of the monotonic one, and no rotation goes out until the machine has
  been awake 15 seconds. This is the guard for the failure below: a laptop idling
  overnight is awake 2-9 seconds every ~15 minutes, and a rotation fired into one
  of those windows cannot get its answer back. It is also the only sleep signal
  that works on Windows, which has no wake observer in this shell.
- **Push to webview.** Every shell-side token change emits
  `native-auth:token-update` to every window that shows the bundle, so the webview's
  cache mirrors rotations and session death. A window that navigated to another site is
  skipped (see [Security model](./architecture.md#security-model)).
- **Fresh on read.** `getTokens` refreshes first when the token is expiring, so
  the app resumes instantly after long idle instead of a 401→refresh round trip.
  `ensure_fresh` (awaits the rotation) is for callers with a person waiting;
  background reconnect loops use `refresh_soon` (fires it off) instead.

> **Every rotation is a chance to lose the session.** The authorization server
> issues rotating refresh tokens (`reuseRefreshTokens(false)`) and retires the
> presented one the moment it mints the next, honouring it for only 60 seconds
> after that (`openframe.authz.refresh-token-grace-seconds`, oss-lib #2919,
> shipped 2026-11). So a refresh whose *response* is lost — connection broken
> mid-answer, which is what a Wi-Fi transition looks like — leaves this side
> holding a token the server has already retired, and the only recovery is to
> present it again inside that minute. Any later and the refresh is rejected and
> the user signs in again.
>
> Observed end to end on 2026-08-01. The machine was idling on battery in
> maintenance DarkWake, awake 2-9 seconds every ~15 minutes. The access token died
> inside one of those sleeps; at the next resume the background poll asked for a
> rotation and POSTed at 01:33:30 UTC, the same second the machine went back to
> sleep. The answer never arrived. Thirty-two minutes later the next caller
> presented the same token and got a 401, and custody was cleared. Note where the
> POST came from: the poll, not the reconnect path this design had already moved
> rotations out of.
>
> What the shell can do, and does: refuse to rotate until the machine has been
> awake long enough for an answer to come back (`spawn_wake_watch`), bound the
> request on the wall clock so a POST the machine sleeps through cannot hold the
> single-flight lock for fifteen minutes, keep rotations as infrequent as the
> margin allows, and name both the case and the caller in the log when a
> rejection follows a lost answer. And it settles a lost answer inside the grace
> window: after an unknown outcome every caller is held back, and the shell
> presents the same refresh token again **on its own, 35 seconds after the lost
> POST went out** (`LOST_ROTATION_RETRY_AFTER_SECS`,
> `schedule_lost_rotation_retry`). 35 seconds is past the gateway's 30-second wait
> on the auth server, so the lost POST should not rotate over the
> re-presentation, and inside the 60 seconds the server honours the token,
> counted from a rotation that came after the send. A rotation, a sign-in or a
> sign-out cancels it. A re-presentation that never leaves the machine is tried
> again until 55 seconds after the send (`LOST_ROTATION_RETRY_WITHIN_SECS`). An
> answered error gets the same re-presentation without the hold on callers. The
> rule the re-presentation replaced held the token for 60 seconds counted from
> giving up (the send plus the 10-second budget), then waited for a caller, so
> the next presentation always came after the window had closed and its 401
> signed the user out (CU-17tkuw64r3v).
>
> What is still lost: a machine that sleeps through the window, which is the
> 2026-08-01 case above (it re-presents once it has settled after the resume,
> the best left to try); a lost POST that rotates over the re-presentation after
> all, having reached the gateway late in its 10-second budget; and a
> re-presentation whose own answer is lost too. The shell stops there
> (`arms_re_presentation`): another would land past the first rotation's
> window, and a gateway that answers nothing would otherwise be presented the
> token every 35 seconds with every caller held throughout. The token is left to
> the next caller once that hold is over, as on mobile.

> **The refresh POST sends a body on purpose.** reqwest/hyper omit
> `Content-Length` for bodyless POSTs — *and* for an explicit zero-length body.
> Over HTTP/1.1, some CDN front ends reject `Content-Length`-less POSTs with
> `411 Length Required` before they ever reach the gateway. Browsers always send
> `Content-Length: 0`, so the webview path never hit this. Symptom when it bites:
> every shell refresh fails, the access token expires, the webview's delegated
> refresh fails the same way, and the app force-logs-out after 15–30 minutes in
> the tray. The fix is a benign `{}` body, which the endpoint ignores.

### NativeAuth surface

The bridge is shell-agnostic; the frontend feature-detects each method.

**On desktop the bridge gives the page the access token and never the refresh
token.** The shell is the only refresher, so the page has no use for it, and a script in
the page could carry it off and keep using it after the access token expires. `getTokens`, `refreshTokens` and the `native-auth:token-update`
event carry `{ accessToken }` alone (`PageTokens` in `tokens.rs`), and `start` and
`completeSignup` the access token alone inside a `LoginOutcome` (`lib.rs`). Mobile's
plugins still hand over both. Nor does the page get a
sign-in ticket: each one is worth a refresh token to whoever spends it, so the shell
spends them itself.

| Method | Notes |
|---|---|
| `start` | OAuth in the user's default browser. The shell reads the callback and resolves with its outcome, never its ticket (`LoginOutcome` in `lib.rs`): `session` with the access token, after redeeming the session ticket at the shared host's `/oauth/dev-exchange` itself; `signup`, keeping the signup ticket; or `error` with its code. It holds the session back until the page stores it, because `completeShellLogin` resolves the tenant first and may give up. A newer `start` drops what an older one held. |
| `cancel` | Desktop only. Ends the waiting `start` with `USER_CANCELED`; returns whether one was waiting. |
| `pendingSignup` / `completeSignup` | Desktop only. The signup screen's two calls, made by the shell with the signup ticket it holds: who the identity is (`/sas/oauth/login/sso/pending`), then the organization (`POST /oauth/login/sso/complete`), whose session ticket it redeems as `start` does. `completeSignup` rejects with the gateway's own sentence (a taken domain), the ticket kept for the retry, or with null. |
| `get` / `set` / `clearTokens` | `set` takes the access token alone and commits the session the shell holds for it, once; any other write is refused. The page has no other session to write: the shell redeems every ticket. |
| `refreshTokens` | Optional. Its presence means "the shell owns refresh", and the webview stops calling the refresh endpoint entirely. Takes `{ rejectedAccessToken }`, the bearer the gateway refused. Resolves with the tokens (empty = session over, the webview logs out); rejects on any transient failure, which the webview treats as "keep the session, fail this request". |
| `revokeSession` | Desktop only. The `GET /oauth/logout` with the `Refresh-Token` header that `logoutAsync` sends itself elsewhere, since the page here has no token to put on it. Bounded to 10 s, because the sign-out goes ahead whatever it reports. |
| `setTenantHost` | Persists the login-learned tenant origin shell-side, so shell networking has a gateway without depending on webview storage. Refuses anything but a bare `https` origin under the shared host; see [Security model](./architecture.md#security-model). |

### Where the login ends

The login runs in the user's **default browser**, finishes on a hand-off page of
the web app on the shared host (`/auth/desktop-return/`), and comes back on this
app's own scheme, `openframe-console://auth`.

The page exists because a redirect straight to the scheme commits no document: the
tab kept the last page it had, for OpenFrame SSO the credential form, which read as
a failed login. The page shows the outcome ("You're signed in. You can close this
tab.") and launches the scheme with it. The gateway's outcome rides in the page's
fragment, so it is never sent to a server (`apps/web/src/lib/desktop-auth-return.ts`).
It does reach the browser's history, as the URL the tab landed on before the page
strips it; the ticket's single use and short life (below) are what bound that.

The browser is the whole point. A window of ours is a fresh cookie jar, so an
identity provider the user is already signed into on this machine cannot see that
session and asks for credentials again — the complaint that started this. The
default browser holds the session. It also keeps the flow out of the embedded
user agents Google rejects with `disallowed_useragent`.

Three gateway behaviours have to line up, and a native login needs all three:

- **`authMobile=true` is what produces a dev ticket at all.** The gateway appends
  one when `dev-ticket-enabled` *or* the login asked for `authMobile`
  (`OAuthBffController.callback`), and prod has dev-ticket issuance **off**. The
  shell used to log in with `authMobile=false`, so against prod the callback
  carried no ticket and the app sat on the sign-in screen. Non-prod hid it: dev
  tickets are on there, so any callback carried one.
- **The redirect must be allow-listed verbatim.** The SaaS gateway's
  `TenantDomainRedirectResolver` replaces a requested `redirectTo` with the
  tenant's own domain unless it matches an entry of
  `openframe.gateway.redirect.allowed-uris` by exact string equality. So the
  hand-off page's exact URL, `https://<shared host>/auth/desktop-return/#`, has
  to be in that list alongside mobile's `com.openframe.app://auth`, in every
  environment that serves a build with the hand-off page (`allowed-uris` in
  `openframe-saas-shared/configs`).
  `openframe-console://auth` stays listed for installed builds whose bundled
  frontend still redirects straight to it. The OSS gateway binds
  `DefaultRedirectTargetResolver` instead, which honours any requested redirect,
  so it needs no configuration.
- **`mobile-auth-enabled` gates the exchange.** `/oauth/dev-exchange` is refused
  when both it and `dev-ticket-enabled` are off.

Why not reuse mobile's `com.openframe.app://auth`, which is already allow-listed?
Because the browser hands the callback to **LaunchServices/the registry**, not to
a webview we can watch, so the app has to make a real machine-wide claim on the
scheme it names. Mobile has already partitioned `com.openframe.app*` across its
three lanes (`.stage`, `.dev`), the prod iOS lane registers the flat name, and an
Apple Silicon Mac can install that build — leaving the desktop appropriating
another app's identity with nowhere of its own to grow per-env lanes into. One
line of gateway config buys a namespace this app owns.

Registration is per-platform, and both halves are ours to keep in sync with
`URI_SCHEME`:

- **macOS** — `CFBundleURLTypes` in `src-tauri/Info.plist`, which the Tauri CLI
  merges into the generated bundle plist. Delivery is an Apple Event, surfacing
  as `RunEvent::Opened`; argv never carries it. The plist is the one copy of the
  scheme the compiler cannot see, so a test reads it back and fails if it and
  `URI_SCHEME` ever drift — the failure it prevents is silent, sign-in simply
  stops arriving.
- **Windows** — an HKCU key written on every launch by `register_url_scheme`, the
  same routine that registers the scheme toasts activate. Delivery is argv:
  forwarded by the single-instance plugin when the app is running, in our own
  argv when the callback cold-starts it.

The frontend names the scheme as `DESKTOP_APP_SCHEME`
(`apps/web/src/lib/desktop-auth-return.ts`): the hand-off page launches it, and
`nativeLogin` passes it to `start` as the `callbackScheme`. Web tests read
`URI_SCHEME`, `AUTH_CALLBACK_HOST`, `LOGIN_TIMEOUT` and the `*_ERROR` rejection
codes out of `src/lib.rs` and fail when one side changes without the other. They
run with the web unit tests, which CI does not start for a desktop-only change.
`start` still rejects a `callbackScheme` that is not the registered one rather
than opening a browser whose callback could only ever time out.

A callback carries one of `devTicket` (the session), `signupTicket` (an identity
with no account yet; the app finishes the signup on its own screen) or `error`
(`USER_CANCELED` or `SESSION_EXPIRED` from a page left mid-flow; the frontend
reads any other code as an auth-server reference). When a callback carries more
than one, the shell takes `signupTicket`, then `error`, then `devTicket`
(`callback_outcome`, the order the page read them in), spends or keeps the ticket,
and hands the frontend the outcome (see [NativeAuth surface](#nativeauth-surface)).
A callback with **none** ends the login as a failure: the gateway puts one on
every `authMobile` callback, so its absence means the flow never reached the BFF
callback. The hand-off page sends exactly that bare
callback when it is landed on with nothing, so the app stops waiting at once.

> **What the browser flow gave up.** The old login window also accepted *any*
> URL carrying a ticket, which covered a gateway that dropped the requested
> redirect and put the ticket on the tenant landing instead. That fallback is
> gone — such a ticket now lands in the browser, out of this process's reach — so
> against SaaS the allow-list entry is a hard requirement, not a nicety. The
> symptom when it is missing is a login that hangs until `LOGIN_TIMEOUT` (5
> minutes) and logs which URI never arrived.
>
> **Cancellation is weaker too.** Closing the window used to reject the pending
> login immediately. A browser tab the user abandons signals nothing, so the end
> has to come from the app: its waiting screen's Cancel calls `native_auth_cancel`,
> which resolves the pending login with `USER_CANCELED`, and otherwise the timeout
> ends it. A stale callback arriving after either resolves nothing and says so in
> the log.

> **Two things the callback does not do, and mobile does not either.** It carries
> no CSRF nonce — the allow-list matches the redirect by exact string equality,
> so a `?state=` of ours cannot be added to it without a gateway change — and the
> scheme claim is not exclusive on any desktop OS. A dev ticket is a one-time
> UUID with a 120s TTL, which bounds but does not close either gap. Both are
> worth revisiting if the allow-list ever learns to match ignoring the query.
> The hand-off page widens the first gap: it launches whatever ticket its fragment
> holds, so a crafted `…/auth/desktop-return/#?devTicket=…` link gets the launch
> from OpenFrame's own origin, which a browser told to always allow it opens
> without asking — a login CSRF against a sign-in that is waiting.

> **The gateway also sets auth cookies on the callback response**
> (`buildFoundWithCookiesAndClearState`), so the user's real browser keeps the
> same access/refresh pair the shell just took custody of. That collides with the
> "exactly one refresher" invariant above if the user then opens the web app in
> that browser: whichever side rotates first retires the other's token. Not
> introduced here — mobile's `ASWebAuthenticationSession` shares Safari's jar the
> same way — but it stops being confined to a webview we destroy.

> Verified: `cargo test` covers the callback classification (our scheme + `auth`
> host, ticket present after either `?` or `&`, a tenant landing rejected). The
> end-to-end browser round trip is **not** verified — macOS cannot route a scheme
> to an unbundled `tauri dev` binary, so it needs a built, signed `.app` launched
> once from `/Applications`, and Windows needs a built install to write HKCU.

## Notification plane

### Connection (`src-tauri/src/nats.rs`)

NATS over WebSocket against the gateway, with the bearer in the upgrade's
`Authorization` header and never in the URL, which load balancers log. The fork's
`websocket_headers_callback` reads the stored bearer on every dial, so a reconnect
after a rotation needs no rejected round trip first, and a reconnect after hours in
the tray dials with a fresh bearer. With no bearer stored the upgrade goes out
without the header. The fork's `auth_url_callback` is invoked when the gateway
rejects the upgrade (a 401) and returns the bare connect URL; it is where the
backoff on consecutive rejections and the parking below plug in. A connection
replaced by a tenant switch dials without a bearer, so the new tenant's token never
reaches the old tenant's gateway.

- Credentials are read before every dial. A capped exponential backoff, plus a
  separate guard on consecutive auth failures — without it a revoked token
  re-dials with full TLS+WS handshakes every ~200 ms forever.
- The dial reads the *stored* bearer and kicks a rotation off in the background
  rather than awaiting one. Awaiting it put a rotation inside this loop, which
  runs precisely when the network has just broken — the one condition under which
  a rotation's answer goes missing. A rejected dial costs a backoff; a lost
  rotation can cost the login.
- With nobody signed in, the callback **parks** instead of returning an error.
  Returning one does not stop the fork — it logs and re-enters its connect loop,
  which is how one overnight logout produced a full TLS+WS handshake every 30
  seconds for two days. Nor can the loop be stopped from outside: between
  connections the connector task sits inside its own connect loop and is not
  polling the client's command channel, so dropping the `Client` is unobserved.
  Blocking in the callback suspends the task that actually needs suspending, and
  resuming is just returning a URL — so sign-in needs no separate wake-up.
- While the tenant is gone (see **Tenant gone** above) the delay callback returns
  five minutes plus jitter and the auth callback parks, so a deleted tenant costs a
  handful of dials an hour instead of one per capped backoff (~160/h).
- On every `Connected` the subscription is re-established, because the subject
  changes when the signed-in user does.
- Sign-in on the same tenant re-subscribes on the live connection; a tenant switch
  tears the connection down and re-dials, since the connection itself is then
  wrong. A single-runner guard prevents overlapping switches from starting two
  dial loops.
- Tearing down cannot stop a connection that is between connections (above), so
  each one is dialled under a generation number its callbacks carry, and a switch
  bumps it. A superseded connector parks at its next delay or auth callback,
  after at most the dial already under way. Without that it dialled the previous
  tenant every 15–30s until restart, which is a deleted tenant's gateway after
  its sign-out and the next sign-in, and counted those failures toward the new
  tenant's gone detection.

### Subscription and dispatch (`src-tauri/src/notifications.rs`)

- Subject `user.<userId>.notification`, where the user id is the `userId` claim of
  the access token (`sub` is the email).
- Envelope contract: anything with a `title` is displayable; the description is
  truncated for the notification body.
- Notifications fire **only when the main window is hidden or unfocused**. The
  webview's own subscription keeps driving the in-app drawer — duplicate delivery,
  different sinks. A badge accumulates while hidden and clears on focus.
- The click payload is the envelope narrowed to its routing fields, in the
  envelope's own shape: top-level `type` and `category` plus `attributes` with
  `ticketId`, `dialogId`, `insightId`, `recordingId`, `deviceId`,
  `connectionId`, `mailboxId`, `approvalRequestId`, `machineId`, `destination`,
  `organizationId` and `link` — what the frontend's mapping
  (`resolveNatsNotificationAction`) reads, plus the id the action buttons need.
  `link` is an announcement's page (an https URL of up to 1,024 characters),
  which the webview opens in the system browser, or in the app when it is on the
  tenant's own origin. A click with a link also carries the top-level
  `notificationId`: no arrival reads an announcement, so the webview reads it
  when the click opens the link. The rest of `attributes` can be arbitrarily
  large, and the payload has to fit inside a Windows activation URI.
  `src-tauri/src/notification-click.json` holds the cases both sides are tested
  against, so a field the mapping starts reading cannot be left out of the
  payload.
- Every logout path tears the subscription down — including a session death the
  shell detects itself, which the webview may not notice for hours while idle in
  the tray. Otherwise the previous user's notification content would keep
  arriving, and reach whoever signs in next.

### Click delivery

`notify-rust` was replaced because its click callback only fires for a live banner
in the current process: a click from the notification centre, or one that
cold-starts the app, went nowhere.

- **macOS, bundled builds** (`macos_un.rs`) — `UNUserNotificationCenter` with a
  delegate. The payload rides in the notification's `userInfo`, so every click is
  reported: live banner, notification centre hours later, or a cold start.
  Permission is requested once, after the first successful subscribe, so an
  unauthenticated shell never prompts.
- **Windows** (`windows_toast.rs`) — toast XML using protocol activation, built
  and posted through `openframe_common::notify` (`windows_toast.rs` keeps the size
  budget, the button-argument codec, `press_for` and `toast_tag`), because the available toast crates only support in-process
  foreground activation, which dies with the process. Clicks open a custom URI
  registered under `HKCU` at startup; a warm click reaches the running instance
  through single-instance argv forwarding, a cold click launches the app with the
  URI in argv. The action buttons take the other route, through a COM activator —
  see below.
- **macOS dev builds and Linux** have no backend. The notification APIs abort
  without a bundle identifier, so test notifications against a built app.

> **A built `.app` is not enough on macOS — it has to be signed.** `tauri build`
> ships the bundle carrying only the linker's ad-hoc signature (`codesign -dv`
> reports `flags=…(adhoc,linker-signed)` and an `Identifier` derived from the
> binary name, not `com.openframe.console`). UserNotifications refuses to serve
> an app it cannot identify: `requestAuthorization` **and** every
> `addNotificationRequest` fail with `UNErrorDomain error 1`
> (`UNErrorCodeNotificationsNotAllowed`), which reads in the log as
> "authorization failed" followed by "request rejected" for each notification —
> the plane is otherwise working, envelopes arrive and are dispatched. Signing
> the bundle with any real identity fixes it:
> `codesign --force --sign "Apple Development: …" "path/to/OpenFrame Console.app"`,
> after which `codesign -dv` shows `Identifier=com.openframe.console`. Every local
> build needs it again; only `release.yml` signs.

A cold-start click fires long before the webview's listener mounts, so all paths
funnel through a stash: the payload is parked until the webview signals readiness,
which drains it and opens the gate for direct delivery. The gate closes again on
each new document and when the main window is destroyed, because the listener does
not survive either.

### Action buttons

Some notifications complete their work from the banner, with no window and no
webview: **Approve / Reject** on an AI tool-approval request, **Reply** on a Mingo
message. Both are plain authenticated ai-agent GraphQL mutations
(`resolveApprovalRequest`, `sendMessage` on `/chat/graphql`), so the whole
decision runs in Rust (`chat_api.rs`) against the tenant host, with a bearer from
`tokens::ensure_fresh`.

Which buttons a notification earns, what a pressed one does, and how the outcome
comes back have one implementation for both platforms (`notification_actions.rs`);
each backend owns only its own plumbing. The button set is derived from the click
payload — and only when the id the button needs actually survived the payload
projection, because an Approve that can resolve nothing is worse than no Approve.
Only the buttons run in the background: a body click or "Open" is still the
existing click path, and so is any action this build does not recognize.

> **The session, not the notification, is the authority.** A banner can sit in
> Notification Center or the Action Center for days, across a sign-out or a
> different user signing in on the same machine. So every background action first
> resolves a live session (`chat_api::active_session`: tokens that refresh, an
> access token still inside its `exp`, a `userId` claim) and refuses unless that
> session is **the same user the notification was delivered to** — the
> subscription's user id is stamped into the notification at fire time for exactly
> this comparison (macOS `userInfo`, Windows button arguments), and an unstamped
> notification from an older build is refused.

There is no window to report into afterwards, so the outcome comes back as another
notification: a plain confirmation on success, and on failure a re-post of the
original — same buttons, same payload, the reason in the body — so the decision is
still there to retry with. A failed reply carries the typed text back with it,
since responding to a notification clears the inline field.

#### Superseded notifications

A notification is not always the last word on what it is about. The gateway
**republishes** one when its subject changes — for an approval request, once it has
been decided — under the same notification id, carrying:

| Field | Meaning |
|---|---|
| `eventType` | `CREATED` for the first push, `UPDATED` for one that supersedes it. Absent → `CREATED`. |
| `attributes.resolution` | Backend `ApprovalResolution`: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`. |
| `attributes.resolvedByName` | Who decided it. |

That is a *correction*, not a second notification, and the shell has to read it as
one — otherwise the republished copy arrives as a fresh banner still offering a
decision that has already been made, whose only possible outcome is the gateway
refusing it (`userErrors` code `ILLEGAL_STATE`). The frontend's drawer resolves
this by mutating the existing entry in place; the shell mirrors that decision by
decision:

- **It does not alert again.** An `UPDATED` envelope is posted with
  `SuppressPopup`, so it lands in the Action Center without raising a banner, and it
  does not increment the unread badge. The user was already interrupted once for
  this notification; what changed is the outcome of a decision, not a new one.
- **It lands on the banner it supersedes.** Approval toasts are tagged on Windows
  with their `approvalRequestId` (`notification_actions::approval_request_id`), and a
  tagged toast *replaces* the one already carrying that tag. The follow-up the shell
  posts after its own press carries the same payload, and so the same tag, so it
  also lands on the toast it just resolved.
- **A settled request loses its buttons.** `note_resolution` records the verdict off
  the wire — from any envelope, whether or not it is displayed — and `live_kind_for`
  posts anything still carrying that request with no decision attached. Only the
  three terminal resolutions count: `PENDING` on the wire is still a decision to
  make, the same line the frontend's `resolutionToStatus` draws.
- **A press that beats the update is not an error.** Nothing recalls a banner the
  user is already looking at, so a press can still arrive against a settled request.
  It is caught one round-trip earlier than the gateway where the verdict is already
  known, and past that `ILLEGAL_STATE` itself is read as *already resolved*: the
  outcome notification says so plainly instead of reporting a failure, and does not
  re-offer a closed decision.

The tag is deliberately approval-only. Messages are not republished, and replacing
a message toast would hide one the user has not read.

Two places where the shell is deliberately looser than the drawer: an `UPDATED`
envelope for a banner that is no longer in the Action Center still lands there
(silently, settled) rather than being dropped — the drawer refuses to resurrect a
dismissed card, but `ToastNotificationHistory`'s `GetHistory` has no `WithId`
variant, so an unpackaged app cannot ask what is still on screen. And the shell has
no equivalent of the drawer's auto-read: the Action Center entry is the user's to
dismiss.

#### macOS (`macos_un.rs`)

Three categories are registered at init (`setNotificationCategories` replaces the
whole set, so it is one call): approval, message, and the default one-button set
every other notification keeps.

**How many buttons the user sees is macOS's call, not ours.** A banner folds every
action behind the "Options" chevron regardless of count — two collapse just like
three (verified on 15.x), and no action or category option overrides it. Only the
Alerts notification style, which the user chooses in System Settings, renders
actions as buttons. What the app does control is what is in that menu, so the
approval category carries the decision and nothing else.

Approve additionally carries `AuthenticationRequired`, but that is only macOS's
device-lock gate: on an unlocked Mac it prompts for nothing, which is why it is not
the gate that matters. Reject is `Destructive` and one click — denying a tool
execution is the fail-safe direction, so it must not be harder than approving.

#### Windows (`windows_activator.rs`)

Protocol activation, which still carries the body click, cannot carry these: it
delivers no user input at all — so an inline reply is impossible through it — and
it cannot run in the process that is already running. Both need a COM
`INotificationActivationCallback`, so the buttons declare
`activationType="background"` and Windows resolves them to a CLSID registered
against the app's AUMID.

- **Registration** is HKCU-only and rewritten on every launch, like the URI scheme,
  so the CLSID always names the current exe:
  `Software\Classes\CLSID\{CLSID}\LocalServer32` gets `"<exe>" -ToastActivated`,
  and `Software\Classes\AppUserModelId\<AUMID>` gets a `CustomActivator` value. The
  installer already stamps the AUMID itself onto the Start Menu shortcut (tauri's
  NSIS `SetLnkAppUserModelId` writes the bundle identifier, which is what toasts
  are posted under) but has no property for the activator.
- That key is also the AUMID registration, so a **dev build** posts under its own
  identifier instead of borrowing PowerShell's — which could never have carried our
  CLSID, and so could never have had working buttons. Unlike macOS, the buttons can
  be exercised without an installed build.
- A toast can wear the app's **logo** in two places, and they are separate
  mechanisms — neither covers the other:
  - the **header icon**, beside the app name, from `IconUri` on the AUMID key. This
    is the one in use. A Start Menu shortcut carrying the AUMID is not enough, even
    when its icon is the app's own: verified against an MSI install whose shortcut
    points at a world-readable copy of `icon.ico` and whose toasts still came up
    blank until `IconUri` was written.
  - the **image inside the notification**, from `<image placement="appLogoOverride">`
    in the XML — the large logo beside the text. Deliberately **not** used: it is out
    while the notification layout is being designed.

  The file is embedded in the binary — so a dev build wears the same logo as a
  shipped one — and laid down in the app-config directory on first use, because the
  notification platform resolves it out of process and a toast left in the Action
  Center still resolves it after the app has exited or been uninstalled.

  > **The identity is cached per AUMID, and the cache outlives the registration.**
  > Windows resolves name and icon the first time an AUMID posts, and the WPN user
  > service holds that answer: a build that posted before `IconUri` existed leaves
  > the AUMID stuck on the generic placeholder no matter what is written afterwards.
  > Fresh installs are unaffected — `register` runs at startup, before the first
  > toast — but a machine that ran an older build needs the cache dropped once
  > (`Restart-Service WpnUserService_*`, a sign-out, or a reboot). Verified both
  > ways on Windows 11 26200: a never-used AUMID with `IconUri` set renders the logo
  > immediately, and the app's own AUMID kept the placeholder until that service was
  > restarted. The shell does not restart system services to paper over this.
- The class object is registered from an **MTA** thread, so activations arrive on an
  RPC thread and no message pump is involved — the only thread with a pump is
  Tauri's event loop, which must not block on a network call. It is registered from
  the instance that survived the single-instance check, so COM never routes an
  activation into a process that is about to exit.
- Windows has no per-notification sidecar like macOS's `userInfo`, so the payload,
  the title and the delivered-to user id ride in each button's `arguments` string.
  The click payload is already projected down to ids, which is what keeps a toast
  inside the platform's ~5 KB cap when the arguments are repeated per button. The one
  long field is an announcement's `link`: when it would take the toast to
  `TOAST_XML_BUDGET`, `toast_xml` posts it without the link
  (`notifications::without_link`), and the click lands on the notifications page.
- A press that arrives while the app is **quit** starts it through `LocalServer32`;
  that launch opens no window, so a background decision completes invisibly and
  leaves the app resident in the tray. A press that needs the app opens the window
  itself, since setup no longer will.
- Reject is styled `Critical` (red), the closest Windows has to Destructive. Windows
  renders these inline rather than behind a chevron, so the approval decision is
  actually visible on the banner — better than the macOS result above.
- **`hint-buttonStyle` has exactly two values**, `Success` and `Critical`; there is
  no arbitrary button color, and `useButtonStyle="true"` on the root is what enables
  either. An unrecognized value — a hex color, a plausible-sounding `Warning` — is
  not rejected, it is silently ignored and the button renders plain, so a colour
  that "did not take" looks identical to one never set. Verified on Windows 11 26200.
- The title and the body are clamped before the XML is built, because a document
  over the platform's ~5 KB cap is not rejected loudly — the toast simply never
  appears, and the title is repeated inside every button's arguments. One
  consequence: a failed reply's echoed text is bounded here where it is not on
  macOS, so a very long reply comes back truncated rather than not at all.

## Known gaps

- No feature-flag gate on notifications. A webview-independent plane cannot wait
  on webview state; silence at the subject level is the effective gate.
- A user switch **on the same tenant** re-subscribes over a connection the gateway
  authorized with the previous user's bearer. Whether that is rejected depends on
  the gateway's subject-permission model, which is not verified here.
- Moving the interactive streams behind a shared transport abstraction, so the
  shell owns a single connection, remains possible but unjustified — nothing
  consumes those streams while hidden.
- On **macOS**, an action taken while the app is quit relaunches it, and launch
  opens the main window — so that path completes the action but does not stay
  invisible. Suppressing the window would mean knowing at setup time that a
  response is coming, which the delegate only reports afterwards. Windows does not
  have this gap: its launch carries `-ToastActivated`, which says up front that the
  process exists only to serve a press.
- Toast activation does not reach a process running **elevated**, so action buttons
  do nothing for a shell started as administrator.
- A superseding notification is folded into the banner it supersedes on **Windows
  only**. Each UN request is posted under a fresh UUID, so on macOS the update
  arrives as a second banner, and it alerts. The platform-neutral halves — no
  buttons on a settled request, `ILLEGAL_STATE` read as already resolved — apply
  there as they do here, so the second banner is inert rather than misleading. Giving
  `macos_un::post` the same identity (`UNNotificationRequest` replaces a request
  whose identifier it already holds) and honouring `Delivery::Update` would close
  it; it is left alone because it cannot be built or exercised from the Windows
  toolchain this was fixed on.
