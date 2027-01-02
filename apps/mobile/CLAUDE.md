# openframe-mobile

Capacitor 8 **iOS + Android shell** for OpenFrame. **No UI code lives here** — it bundles
the static export of `apps/web` in this repository (`scripts/build-web.sh`,
built with `OPENFRAME_BUILD_TARGET=export`). iOS uses SPM, **no CocoaPods**.

How the shell is put together: `docs/project-structure.md`. The repository as a whole: the root `CLAUDE.md`.

## Commands

- `npm run build:web` — frontend export → `www/` → inject `window.__ENV` → `cap sync`
- `npm run web:placeholder` — dev stub bundle (no frontend build needed)
- `npm test` — the over-the-air release scripts' tests and the shared cases (`docs/ota.md`); the hub's code reviewer runs it on pull requests
- `cd ios/OtaCore && swift test` / `cd android && ./gradlew testProdDebugUnitTest` — the shells' over-the-air cores against the same shared cases
- `npm run ota:fixtures` — rewrites the shared manifest and bundle cases (the env and decision cases are hand-written)
- `npx cap sync ios` — copy `www/` → `ios/App/App/public/`, regen configs + `Package.swift`
- `npx cap run ios` / `npx cap open ios`
- `npm run push:demo` — `simctl push` `dev/push-sample.apns` to a booted simulator
- Android CLI build — no system Java; use Android Studio's bundled JBR:
  ```sh
  cd android && JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
    ./gradlew assembleDevDebug     # flavors: assemble{Prod,Stage,Dev}Debug
  ```

`build:web` env vars — **baked at build time, so re-run when any changes**:

| var | notes |
|---|---|
| `NEXT_PUBLIC_SHARED_HOST_URL` | **required** — discovery + login + dev-exchange |
| `NEXT_PUBLIC_APP_MODE` | `saas-tenant` for SaaS builds |
| `NEXT_PUBLIC_TENANT_HOST_URL` | optional single-tenant pin; without it the shell learns the tenant host at login (discovery `domain` + callback origin) |
| `NEXT_PUBLIC_MOBILE_APP_SCHEME` | OAuth callback scheme baked into the bundle |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | dev-ticket observer toggle |
| `NEXT_PUBLIC_MOBILE_AUTH_UI` | `login-only` (default: no Sign Up tab, no in-app org setup, no-account notice — App Review 3.1.1/3.1.3) or `legacy` (the tabbed sign-up flow) |

`www/` and `ios/App/App/public/` are git-ignored artifacts — a fresh clone must stage a
bundle (`web:placeholder` or `build:web`) + `cap sync` before Xcode can build.

## Native code (all of it)

New native features: npm plugin → `cap sync` → Xcode capability → call from TS. See
`docs/using-native-apis.md` (how push is wired) — **don't write Swift unless no plugin
exists.**

- **`NativeAuthPlugin`** — `ios/App/App/NativeAuthPlugin.swift`, mirrored on Android by
  `android/app/src/main/java/ai/openframe/mobile/NativeAuthPlugin.java` (same jsName and
  methods; iOS alone also has `signInWithApple` and `exchangeApple`). Backs frontend
  `src/lib/native-shell.ts`. Methods: `start` (system-browser login), `exchangeTicket`
  (dev-ticket → tokens, reads `Access-Token`/`Refresh-Token` headers),
  `get`/`set`/`clearTokens`, `getSafeAreaInsets` (reads the **window**, not the web view —
  see the fullscreen gotcha below; `env()` insets read 0 only for the first ~100ms after
  load, measured on iOS 26.5 — not permanently), and `isBiometricAvailable` /
  `isBiometricLoginEnabled` / `enableBiometricLogin` / `disableBiometricLogin`,
  `refreshTokens` (shell-owned refresh, see below) and `setTenantHost` (the login-learned
  origin + the shared auth host, https only) — both platforms. The callback scheme is
  registered in **Info.plist `CFBundleURLTypes`** (iOS) and **`strings.xml` + the manifest
  intent-filter** (Android).
- **`TokenLifecycle.swift`** (iOS) / **`TokenLifecycle.java`** (Android) — the in-memory
  token pair, the single-flight refresher against `/oauth/refresh`, the foreground poll,
  and the `tokenUpdate` plugin event that mirrors every change into the WebView.
  `TokenStore.swift` / `SecureTokenStore.java` underneath are the dumb accessors (plus the
  biometric marker); policy stays in the lifecycle. On Android it is a process singleton
  (`TokenLifecycle.get(context)`) with its own single-thread "store queue", reached from
  `OpenFrameApplication` — the Capacitor bridge exists only while `MainActivity` does, and
  the notification path runs with no Activity at all.
- **`NativeFilesPlugin`** — `ios/App/App/NativeFilesPlugin.swift`, mirrored on Android by
  `android/app/src/main/java/ai/openframe/mobile/NativeFilesPlugin.java` (same jsName +
  method surface). Backs frontend `src/lib/native-files.ts`. Methods: `downloadFile`
  (fetch a URL natively → iOS share sheet / Android `MediaStore.Downloads`, share chooser
  below API 29; resolves `{savedToDownloads}` so the caller knows whether the landing was
  visible to the user or silent), `pickFiles`
  (OS picker → native **paths**, not `File`s), `uploadFile` (stream a path to a presigned
  URL). See the attachments gotcha below for why none of this can happen in the WebView.
  `uploadFile` refuses a `path` outside its staging dir on both platforms — it streams
  that file out and then deletes it, and the path arrives from JS.
- **`MainViewController.swift`** — registers local plugins with the bridge; enables WKWebView
  **edge-swipe back** (`allowsBackForwardNavigationGestures` → WebKit history incl.
  `pushState` → SPA `popstate`); puts `NewWindowRouter` in front of Capacitor's UI delegate.
- **`ExternalLinksPlugin`** — `ios/App/App/ExternalLinksPlugin.swift` (SFSafariViewController)
  and `android/app/src/main/java/ai/openframe/mobile/ExternalLinksPlugin.java` (Custom Tabs).
  No JS methods: it answers Capacitor's `shouldOverrideLoad`, which every navigation asks
  before Capacitor's own fallback hands an off-origin URL to Safari / the default browser.
  Takes top-level `http(s)` URLs off the app origin and opens them in an in-app browser,
  after first offering them to the app that claims the link (iOS `.universalLinksOnly`,
  Android 11+ the default non-browser handler: `FLAG_ACTIVITY_REQUIRE_NON_BROWSER |
  FLAG_ACTIVITY_REQUIRE_DEFAULT`). Left to the system: store hosts (`systemHosts` /
  `SYSTEM_HOSTS`, which must cover the web's `mobile-app-links.ts` listings — a tab would
  render the store page instead of opening the store), every non-web scheme (`mailto:`,
  `tel:`, `itms-apps:`/`market:`, the OAuth callback). iOS subframes are never touched:
  they load in the web view. On iOS `window.open` bypasses `shouldOverrideLoad` (it reaches `createWebViewWith`, which
  Capacitor answers with `UIApplication.open`), hence `NewWindowRouter`; a
  `target="_blank"` link is asked first through `decidePolicyFor` with no target frame.
  Shell-only, not `@capacitor/browser`: that needs a frontend `Browser.open` call, which
  frozen bundles never make. Sign-in is separate (ASWebAuthenticationSession /
  NativeAuth's own Custom Tab). iOS reports the app inactive while the browser is up and
  closes it on a notification tap (see the SFSafariViewController gotcha).
  **A link from a notification tap** (an announcement's `link`, opened by the web's
  `followNotificationTap` with `window.open`) reaches the plugin ~0.2 s before
  `didBecomeActive` (`applicationState == .inactive`), and after `dismissBrowser()` has
  started closing any browser that was up. So `open(_:)` holds an `.inactive` URL and opens
  it on activation (dropped if the app goes to the background first), and `present(_:)`
  waits for an in-flight dismissal through its transition coordinator. Before this both
  dropped the link silently. Verified on the iOS 27 simulator (2026-11-04): background tap,
  tap with a browser up, cold start. A `.background` navigation is still dropped, as
  Capacitor does.
  SFSafariViewController does not share Safari's cookies, so a vendor portal asks to sign
  in again; Custom Tabs run in the default browser (Chrome on most devices) and do.
- **`AppDelegate.swift`** — the three APNs forwarding methods
  `@capacitor-firebase/messaging` requires (NotificationCenter posts; Firebase
  auto-configures in the plugin's `load()`), plus native push retraction and the
  background-fetch completion call (see Push). No window, no URL or user-activity
  handlers: those are the scene's.
- **`SceneDelegate.swift`** — the one window scene (`UIApplicationSceneManifest` in
  Info.plist; window + `MainViewController` from Main.storyboard via
  `UISceneStoryboardFile`). Hands URL opens and user activities — cold (connection
  options) and warm — to Capacitor's `ApplicationDelegateProxy`. See the UIScene gotcha.
- **`NativeUpdate`** — over-the-air web bundles, `docs/ota.md` ("On the phone"). iOS
  `NativeUpdate.swift` (process singleton: boot decision, check), `UpdateChecker.swift`,
  `UpdateStore.swift`, `NativeUpdatePlugin.swift`, over the local SwiftPM package `ios/OtaCore`
  (the format, the state rules and the check schedule, `swift test`); Android
  `NativeUpdate.java`, `UpdateChecker.java`, `UpdateStore.java`, `CheckSchedule.java`,
  `NativeUpdatePlugin.java` over the pure-Java package `ai.openframe.mobile.ota`. Same jsName and
  methods on both: `notifyReady`, `getState`, `check`, `applyPending`; none takes a path, a URL or
  a key from JS. The shell asks its compiled shared
  host which release the environment runs, verifies the signed manifest against the keys compiled
  in from `ota/keys.json`, downloads and unpacks the bundle, and boots it from the next launch
  through its own launch hook (`MainViewController.instanceDescriptor()`, `MainActivity.onCreate`).
  A bundle boots on trial until the web app reports `notifyReady()`; two trial launches without
  it and the shell goes back to the bundle before. Both cores pass every case in `ota/fixtures`:
  a format change goes into the scripts, both shells and the cases in one PR.
  **`BRIDGE_LEVEL`** (`NativeUpdate.bridgeLevel` on iOS, `NativeUpdate.BRIDGE_LEVEL` on Android) is
  bumped with any bridge addition.
- **`OpenFrameApplication.java`** — the Android process-level init point (manifest
  `android:name`): installs the lifecycle's foreground observer and creates the
  notification channels. **`OpenFrameMessagingService.java`**, **`PushNotifications.java`**,
  **`NotificationActionReceiver.java`**, **`NotificationActionWorker.java`** — the Android
  interactive-notification path, see below.

### Token storage & biometrics

Both tokens live in **one item** — iOS Keychain service `ai.openframe.mobile.auth` account
`tokens`, **`AfterFirstUnlockThisDeviceOnly`** (was `WhenUnlocked` until 2026-09-09: a
notification action taken from the Apple Watch launches the app on a locked iPhone, and a
`WhenUnlocked` item cannot be read there — the action failed and, worse, the launch's empty
read cascaded into a Keychain wipe; see below); Android one AES-GCM blob under a Keystore
key, device-bound. With biometric login on, that item is access-control-bound (iOS
`.biometryCurrentSet`; Android `BiometricPrompt`+`CryptoObject` on an auth-required RSA
key), so a gated read shows **one** prompt and writes stay silent.
`NSFaceIDUsageDescription` is in Info.plist.

- **Enable verifies with an OS prompt.** iOS `evaluatePolicy` — this also surfaces the
  one-time Face ID permission alert at opt-in rather than at the next cold start. Android
  runs one `BiometricPrompt`+`CryptoObject` round-trip of the freshly gated blob, so a
  crypto/provider mismatch fails at enable, not after the ungated copy is gone.
- **Android enable regenerates the bio keypair.** An enrollment-invalidated keypair still
  wraps silently but can never decrypt — without the reset, re-enable loops
  `BIOMETRIC_INVALIDATED` forever.
- Frontend settings toggle + cold-start unlock gate: `native-biometrics.ts`,
  `token-store.ts` in `apps/web/src/lib/`.

### Token refresh (shell-owned, both platforms)

Both plugins implement `refreshTokens`, and **its presence is the switch**: frontend
`token-refresh-manager.ts` delegates every refresh to it and stops POSTing `/oauth/refresh`
itself, and `refreshIfStale()` (the resume refresh) becomes a no-op. Refresh tokens rotate,
and the auth server honours a rotated-away token for only 60s
(`openframe.authz.refresh-token-grace-seconds`), so there must be exactly one refresher —
the shell, which also keeps the session alive while the WebView is idle. Mirrors desktop
`tokens.rs`. Consequence: a misconfigured native refresher is a dead session in ~15 min; the
device log has every step: category `auth` on iOS, tag `OpenFrameAuth` on Android.

- **In-memory pair.** Primed by the first successful read (with biometric login on, that is
  the ONE prompt the WebView drives at launch) and by every write; `getTokens` answers from
  it, so re-hydration (post-login full navigation, unlock retry) never prompts again.
  Without it every background rotation would drive a gated `SecItemCopyMatching`.
- **Outcome taxonomy** per POST: rotated / rejected (401 only) / unreached (never left the
  device: no path, DNS, connect, TLS — retried at 1s, 3s) / answered error (the gateway
  answered with an error that is not about the token: its 502/503 for an auth server it
  could not use, a 429, a 5xx, **403** — not retried within the flight) / unknown (went out,
  no usable answer: timeout, broken response, 2xx with no token headers — not retried within
  the flight). A 403 is deliberately not a rejection: the BFF never answers one here, so it
  is the WAF's, and says nothing about the credential.
- **An answered error holds no caller back.** A rotation is still not ruled out behind one
  (a front end's 5xx over a gateway that finished), so the shell re-presents it exactly as
  it does an unknown outcome, below. But the attempt has settled and nothing is still being
  served that a caller could race, so no caller gets `REFRESH_HELD`: the web view sees
  `REFRESH_ANSWERED_ERROR` and its next refresh goes out. Classed as unknown (until
  2026-11), one held every caller for 35s, the Retry on the web's "can't verify your
  session" screen included. Android pins the classification and the hold rule in
  `TokenLifecycleLostRotationTest` (`outcomeOfAnswerWithoutTokens`, `holdsCallers`).
- **A lost answer is settled inside the grace window.** After an unknown outcome or an
  answered error the shell presents the same refresh token again **on its own, 35s after
  that POST went out** (`lostRotationRetryAfter` / `LOST_ROTATION_RETRY_AFTER_MS`); after an
  unknown outcome every caller before that gets `REFRESH_HELD`. 35s is past the gateway's 30s wait on the auth server (`WebClientConfig`'s
  `responseTimeout`, oss-lib gateway-service-core), so the lost POST should not rotate over
  the re-presentation, and inside the 60s the server honours the rotated-away token, counted
  from a rotation that came after the send — so it gets a fresh pair whether or not the lost
  POST rotated. The old rule (hold 60s from the moment the shell gave up, then wait for a
  caller) always landed outside the window, and its 401 signed the user out (CU-17tkuw64r3v;
  the window shipped server-side 2026-11, oss-lib #2919). A re-presentation that never leaves
  the device (no network yet) is tried again at once, until **55s after the lost POST**
  (`lostRotationRetryWithin` / `LOST_ROTATION_RETRY_WITHIN_MS`). A loss on the shell's own
  re-presentation keeps that window, so its hold ends past it and the shell stops: each lost
  caller POST gets one re-presentation, and a gateway that keeps answering nothing is left to
  callers instead of being re-posted forever. iOS holds a background-task assertion over the wait; Android a
  partial wake lock (its executor's delay stops in deep sleep). On Android these timing rules
  are pure static functions in `TokenLifecycle.java`, unit-tested on the JVM by
  `TokenLifecycleLostRotationTest`; the iOS twin has no test target yet. Still lost: a second lost
  answer in a row; an iOS app backgrounded early in the wait, since iOS grants ~30s of
  background time; a process suspended or frozen past the window (or Android in Doze), which
  re-presents when it runs again; and the lost POST rotating over the re-presentation after
  all, when it reached the gateway late in its 10s budget and the auth server spent the rest
  of the 35s on it.
- **Bridge mapping — reject, never resolve empty.** The frontend maps an empty resolve to
  session-over → `clearStoredTokens()` → `clearTokens`, which also turns biometric login
  off. So only a 401, or a store that is provably **absent**, resolves empty. A store the
  shell cannot read *right now* — `errSecInteractionNotAllowed`: before the first unlock
  after a reboot, or an item still on the old `WhenUnlocked` class while the phone is
  locked — is `DEVICE_LOCKED` on both `getTokens` and `refreshTokens`; a gated store not
  yet unlocked is `BIOMETRIC_LOCKED`; no host is `NO_HOST`; unreached/answered error/unknown/held all
  **reject**, which the frontend reads as transient. `DEVICE_LOCKED` on the launch read
  parks the frontend behind its unlock gate, and the shell pushes the pair on the first
  activation after the unlock, which lifts it. Field incident 2026-09-09: a Watch reply on
  a locked phone, then a background relaunch, read an empty store and wiped the session.
- **`rejectedAccessToken`.** The frontend passes the bearer the gateway refused; if the
  stored one already differs, a rotation beat the call and is answered from without a
  POST. Desktop does the same (`tokens::damping_token`).
- **Custody epoch.** `clearTokens` and a JS `setTokens` (a login) both bump it; a rotation
  that settles under a different epoch is dropped (`SESSION_REPLACED`, transient), never
  written over the new pair or used to clear it.
- **Wall-clock deadline + background task.** Each refresh runs under `beginBackgroundTask`
  and a 10s budget measured on `Date()`, because URLSession's own timers stop while the
  process is suspended. A rotation whose write fails is kept in memory and re-written on
  the next activation / `protectedDataDidBecomeAvailable`.
- **Triggers:** the WebView's delegated call, `didBecomeActive`, a 30s foreground poll
  (refresh when `exp` is within 120s), the shell's own re-presentation of a lost answer
  (above), and `ensureFresh` from the notification actions (below). The last two can run in
  the background: the re-presentation under its iOS assertion, or on Android with its wake
  lock keeping the CPU out of deep sleep through the wait.
- **Refresh base: the SHARED auth host, never the tenant host.** Info.plist
  `OpenFrameSharedHostURL` (from the `OPENFRAME_SHARED_HOST_URL` build setting — the lanes
  pass it from `NEXT_PUBLIC_SHARED_HOST_URL`, so bundle and plist can't drift), else the
  `sharedOrigin` the frontend pushes with `setTenantHost` at login **and on every
  hydration** (`initTokenStore`), so an upgraded install with an old session still gets
  one. Nothing else: the tenant host is a **different gateway**, and its BFF only puts the
  rotated pair in the `Access-Token`/`Refresh-Token` headers when its own
  `mobile-auth-enabled` flag is on — a refresh sent there succeeded server-side, came back
  as a 204 without the tokens, the shell kept the spent refresh token, and the next refresh
  was a 401 that logged the user out (stage, 2026-09-09). Belt and braces, the refresher also
  reads the pair out of `Set-Cookie` when the headers are missing (the BFF always sets
  them). A plain Xcode build has an empty plist value and uses the pushed host; `NO_HOST` in
  the log means the WebView has not pushed one yet — a launch-time poll tick before
  hydration is normal, a repeating one is not.
- **The WebView never writes a rotation back.** Frontend `adoptNativeTokens` mirrors the
  shell's pair (event or delegation result) into the JS cache only; a `setTokens` write-back
  could land on top of a later shell rotation and restore a spent refresh token.
- **Android (`TokenLifecycle.java`, since 1.0.1)** mirrors all of the above, with three
  runtime differences. The refresh base is `BuildConfig.OPENFRAME_SHARED_HOST_URL`
  (Gradle property `-PofSharedHostUrl`, which the Android lanes pass from
  `NEXT_PUBLIC_SHARED_HOST_URL` — required even with `SKIP_WEB=1`), else the pushed
  `sharedOrigin`; hosts live as plain strings in the same backup-excluded
  `ai.openframe.mobile.auth` prefs file. `DEVICE_LOCKED` here means the
  stored tokens cannot be read right now, not a locked phone: the Keystore master key has no
  `setUnlockedDeviceRequired`, the prefs file is credential-encrypted storage,
  and the app is not Direct-Boot aware, so a process only runs after the first unlock. And
  the transport is **OkHttp with `CookieJar.NO_COOKIES`, not `HttpURLConnection`** —
  Capacitor's `CapacitorCookies.load()` installs a process-wide `java.net.CookieHandler`
  bridged to the WebView's jar, `HttpURLConnection` consults it, and the BFF prefers a
  `refresh_token` COOKIE over the `Refresh-Token` header (`fromHeader = !hasText(cookie)`),
  so a stale jar would have turned a valid header refresh into a 401. Logs:
  `adb logcat -s OpenFrameAuth OpenFrameNotifications`.

### Push (all FCM)

`@capacitor-firebase/messaging` only — **don't add `@capacitor/push-notifications`**; FCM
brokers APNs. The Firebase iOS SDK comes via SPM (the `experimental.ios.spm…symlink:true`
block in `capacitor.config.ts` avoids a package-identity collision).

- Foreground banners are suppressed on both platforms (`presentationOptions: []`; Android
  FCM never auto-displays while foregrounded). `notificationReceived` still fires for
  in-app handling.
- **Retraction is native on both platforms.** The backend retracts a banner (read,
  dismissed, approval resolved elsewhere) with a silent `NOTIFICATION_RETRACTED` push and
  resends the rolling `retractedIds` list on every push. iOS: `AppDelegate`'s
  `didReceiveRemoteNotification` removes delivered notifications whose userInfo
  `notificationId` matches (so the `of.feedback.*` outcomes go too); Android:
  `PushNotifications.retract` cancels `tag = notificationId, id = 0`. On iOS an alert push
  has no `content-available`, so its list reaches native code only while foregrounded — in
  the background only the silent retraction itself does. **iOS: that method
  owns the completion call** — with Firebase swizzling on, the handler is a
  GoogleUtilities dispatch-group wrapper that FIRMessaging also calls, and the plugin
  (8.3.0) never calls it; if a plugin bump starts calling it, drop ours or the group
  over-leaves and crashes. Silent pushes never reach a force-quit app, and `simctl push`
  cannot deliver one (it asks for a `background_fetch` launch the app has no mode for) —
  device-only to verify.
- `UIBackgroundModes: remote-notification` in Info.plist; `App/App.entitlements`
  (aps-environment) is hooked into both App-target configs (needs a paid Apple team).
- Permission is requested by the frontend **after login** (`src/lib/native-push.ts`), not
  at launch — so `push:demo` banners only show after that in-app grant. Token lifecycle +
  settings live there too (`registerPushDevice`/`unregisterPushDevice`,
  `notificationSettings`).
- **Before push delivers**, three manual steps: iOS plist in the App target's **Copy Bundle
  Resources**, APNs `.p8` uploaded to Firebase, Push capability on the App ID.

### Interactive notifications: Approve / Reject / Reply

`ios/App/App/NotificationActions.swift` and the Android quartet (`OpenFrameMessagingService`,
`PushNotifications`, `NotificationActionReceiver`, `NotificationActionWorker`) complete two
actions natively, no WebView: Approve/Reject on an approval push, inline Reply on a Mingo
message. The server names the category (`aps.category` on iOS, the `pushCategory` data key
on Android = `APPROVAL_REQUEST` | `MINGO_REPLY`, `ApplePushCategories.java`) and flattens the
ids into top-level payload keys (`approvalRequestId`, `dialogId`, `type`); the shell
registers or renders the button sets under those identifiers and POSTs an ai-agent GraphQL
mutation to the **tenant** host's `/chat/graphql`: `resolveApprovalRequest` `{id, approve}`
and `sendMessage` `{dialogId, content, chatType: "ADMIN_AI_CHAT"}`, each selecting
`userErrors { message code }`. A refused mutation answers **HTTP 200** — the verdict is the
first top-level `errors` entry or `userErrors` entry, and a 2xx body that is neither is a
failure, not a success. Until 2026-10 these were REST
(`/chat/api/v1/approval-requests/{id}/approve`, `/chat/api/v1/messages`); store builds from
before keep calling REST, so the backend keeps it.

**Android renders the notification itself.** The backend's `PushFormatterRegistry` picks
the payload per device: a `PushDevice` whose `appVersion` (sent by the frontend from
`App.getInfo().version` at registration) is ≥ `AndroidDataOnlyPushFormatter.SINCE`
(**1.0.0**) gets a DATA-ONLY message — no `notification` block, `title`/`body`/`groupKey`/
`pushCategory` as data keys, HIGH priority — which the FCM SDK never renders; a device
reporting no version, or an older one, keeps the `notification`-block message the tray
renders. So the 1.0 store build (no version reported) keeps working, and **any Android
build that reports a version must carry `OpenFrameMessagingService`** or its pushes go
dark. `OpenFrameMessagingService` extends the Firebase plugin's service (so JS keeps
`notificationReceived`/`onNewToken`) and the plugin's own manifest entry is `tools:node=
"remove"`d — firebase-messaging binds the first `MESSAGING_EVENT` match for the process
lifetime. `PushNotifications` posts under `tag = notificationId, id = 0` (the FCM SDK's own
identity for the baseline arm, so one cancel retracts both), with a content intent carrying
`google.message_id` + every data key as String extras — exactly what the plugin's
`handleOnNewIntent` keys on, so the JS tap → deep link is unchanged. Buttons land in
`NotificationActionReceiver`, which swaps them for a spinner and enqueues expedited
`WorkManager` work (a receiver's ~10s cannot cover a refresh with retries plus the POST);
the worker replaces the notification in place with the outcome (Android does not dismiss
on action), keeping the buttons on retryable failures and echoing a failed reply's text via
`setRemoteInputHistory`. While the store is biometric-gated and the process holds no pair,
every button opens the app instead (decided per notification at build time).

- **The shell owns `UNUserNotificationCenter`'s delegate** (`ios.handleApplicationNotifications:
  false` in `capacitor.config.ts`, so Capacitor's router never claims it). Installed in
  `AppDelegate.didFinishLaunching` (an action can launch the app in the background with its
  response delivered during launch); the bridge attaches in `MainViewController`. Only the
  three `of.*` action ids are consumed. Everything else — body taps, `willPresent` — is
  forwarded **directly to the Firebase plugin's handler** (not through the router, which
  routes by trigger type and would drop taps on our own local outcome notifications), so
  `presentationOptions: []`, `notificationReceived`, and the frontend's tap → deep-link all
  keep working with no frontend change.
- **Credential = `TokenLifecycle.ensureFresh`**: the in-memory pair, refreshed first if stale,
  never a prompt. A cold launch on a locked phone (the Watch case) reads the item because
  it is `AfterFirstUnlock`, so Approve/Reject/Reply complete from the wrist. A cold, gated
  process cannot read the pair silently: the actions are registered **`.foreground` while
  the marker is on** (re-registered on every marker flip via
  `TokenStore.biometricGatingDidChange`), the app comes forward, the launch read prompts,
  and the response is forwarded so the WebView deep-links to the item to finish there.
  `.authenticationRequired` on all three regardless: an unlock on the phone's lock screen,
  wrist detection on the Watch.
- **Every action ends in exactly one local outcome notification** (there is no window):
  Approved / Rejected / Reply sent; `ILLEGAL_STATE` on an approval → "Already handled" (not
  a failure); `DIALOG_LOCKED` → "Mingo is busy" with the typed text echoed and the original
  category kept so the button is still there; `NOT_FOUND` → "No longer available" (codes from
  `userErrors[].code`, or the gateway's `ErrorResponse.code` on a non-2xx — same values);
  HTTP 401 or no session → "Sign in to OpenFrame"; `recipientUserId` ≠ the token's `userId`
  → "different account"; no host yet → open the app once; HTTP 426 → "Update OpenFrame to
  continue", no retry button, and the tap opens the store. Other failures keep the category
  (retry); the original `userInfo` rides along so tapping the outcome deep-links like the
  push would. The handler's completion is called by 25s regardless; refresh + POST run
  under one `beginBackgroundTask`.
- **Consent caveat (product decision 2026-08-26):** an approval push describes the FIRST
  tool call; one tap resolves the whole request. Honest only once approvals are one-per-tool.
- **Try it on the simulator:** `npm run push:approval` / `push:reply` with the app
  backgrounded, long-press the banner. The demo ids don't exist on any gateway, so expect
  "No longer available"; a real id from a live approval resolves. `simctl push` reaches the
  UN delegate, so the whole action path is simulator-testable; the gated cold-start branch
  is device-only.
- **Android has no `simctl push`.** Send the data-only shape through the FCM HTTP v1 API
  (`dev/fcm-data-only.json` is the payload; needs a service-account token for the flavor's
  Firebase project) — the Firebase console's "test message" is a `notification`-block
  message and never reaches the service. A force-stopped app is in the stopped state and
  receives nothing of either kind. Check the merged manifest for exactly one app-level
  `MESSAGING_EVENT` service (`app/build/intermediates/merged_manifests/**/AndroidManifest.xml`;
  firebase's own `-500`-priority base entry is expected). Reply's `RemoteInput` needs
  testing on API 31+ specifically — an immutable PendingIntent drops the text silently.

### Native chrome + navigation

`@capacitor/splash-screen` + `@capacitor/status-bar` + `@capacitor/app` +
`@capacitor/keyboard`, all driven from `apps/web`.

- **Splash** — `launchAutoHide:false`, `#161616` bg; `hideSplashScreen()` fires after token
  hydration settles, so it covers a cold-start biometric prompt.
- **Status bar** — overlays the WebView, light content on the `#161616` safe-area band
  (`initNativeChrome()` in `native-shell.ts`).
- **Keyboard** — `resize: 'none'`; the height reaches CSS only as `--of-keyboard-inset`,
  published from `keyboardWillShow`/`Hide` by frontend `keyboard-inset.ts`. See the
  keyboard gotcha below for why `'none'` and not the default `'native'`.
- **Back** — iOS uses the WKWebView edge-swipe (above); Android routes hardware/gesture back
  through `@capacitor/app` → `native-back.ts` (close topmost overlay → SPA `history.back()`
  → `App.exitApp()`).
- **Icon + splash art** — generated by `@capacitor/assets` from `assets/` vector sources.
  See the naming gotcha below.

### Connectivity

`@capacitor/network`, consumed by frontend `src/lib/connectivity.ts` — the single signal
behind react-query's `onlineManager`, the offline banner, and the Relay retry policy.

It exists because **WKWebView's `navigator.onLine` is accurate but LATE**, and
`onlineManager` is driven by exactly those two window events, which decide when a paused
query may resume. Measured on an iPhone 15 Pro Max (iOS 26.6) across airplane-mode cycles:
the plugin reported `connected=false` **2.0s before** the `offline` event, and reported
`connected=true` while `navigator.onLine` still read `false` — the `online` event trailed
by ~2.5s in one run and ~60s in another. Paused queries then completed within ~500ms of the
event landing: the resume path was never broken, it was starved. The browser keeps the
standard events, where they are accurate.

This is **link** reachability, not gateway reachability — a captive portal reports
connected. Request outcomes stay the source of truth; this only answers "is there a link,
and did it just come back".

## Auth flow (prototype — dev-ticket path)

Login runs in the **system browser** (ASWebAuthenticationSession / Chrome Custom Tabs), not
a WebView: Google blocks embedded-webview OAuth with `403 disallowed_useragent`.

```
{SHARED_HOST}/oauth/login?tenantId=…&authMobile=true&redirectTo=com.openframe.app://auth
  → BFF exchanges the code server-side
  → gateway 302s the ticket to com.openframe.app://auth?devTicket=…
  → native GET /oauth/dev-exchange → tokens → Keychain/Keystore
  → WebView calls send Authorization: Bearer; refresh via /oauth/refresh (Refresh-Token header)
```

The scheme callback carries no host — the tenant gateway host comes from discovery `domain`
(backend guarantees the exact canonical host; format `test-dev.openframe.build`). Custom
scheme rather than `Callback.https` because claimed-https needs an Associated Domains
entitlement, and the callback should never depend on a site's association file.

## Links that open the app

`https://hub.openframe.ai/open/<an address of the app>` opens this app instead of the browser: iOS Universal Links
(`com.apple.developer.associated-domains`) and Android App Links (the `autoVerify` intent filter). Only
`/open` is claimed, so sign-in, invitation and password reset links stay in the browser.

- **Which site** is per environment: the `OPENFRAME_LINK_HOST` / `OPENFRAME_LINK_SECOND_HOST` build settings
  on iOS, the `linkHost` manifest placeholder on Android: the hub beside each environment's sign-in address
  (`appLinkSite` in the design system's `app-links`; `native-projects.test.ts` in the web app holds them to it).
- **The site has to agree**: it serves `/.well-known/apple-app-site-association` and
  `/.well-known/assetlinks.json` (`lib/open-links/association.ts` in the hub). Android's names the SHA-256
  of the key **Google Play** signs with, not the upload key, so a locally signed build is never verified. The
  key was upgraded in August 2026: list the current and the previous one, which older Androids still check.
  Stage and dev are not on Google Play (Firebase App Distribution, signed with the build Mac's debug key): theirs
  is that key's, so a build from another Mac opens links in the browser.
- **A link and a notification tap land the same way**: both go through the web's routes, and both close an
  in-app browser left up. A notification whose own link is an `/open` link is followed in the app
  (`followNotificationTap`): iOS never gives an app its own Universal Links.
- **The shell reads nothing in a link.** `@capacitor/app` hands it to the web bundle (`receiveShellAppLinks`
  in the frontend's `native-shell.ts`), so a link to a new page needs no store release.
- A Universal Link needs the *Associated Domains* capability on the App ID; automatic signing adds it.


## Per-env builds (prod / stage / dev)

Three identities install side by side. Android uses product flavors; iOS mirrors them with
build configurations.

| | prod | stage | dev |
|---|---|---|---|
| bundle id / applicationId | `ai.openframe.mobile` | `….stage` | `….dev` |
| display / launcher name | OpenFrame | OF Stage | OF Dev |
| iOS scheme + configs | `App`, Debug/Release | `App Stage`, `Debug-stage`/`Release-stage` | `App Dev`, `Debug-dev`/`Release-dev` |
| OAuth scheme (iOS native) | `com.openframe.app` | `….stage` | `….dev` |
| Firebase project | `firebase-94qh` | `firebase-6lif` | `firebase-nwp3` |

- iOS identity is driven by the **`OPENFRAME_DISPLAY_NAME` / `OPENFRAME_URL_SCHEME` build
  settings** that Info.plist references — the prod configs must define them too.
- **`OPENFRAME_SHARED_HOST_URL`** (→ Info.plist `OpenFrameSharedHostURL`; Android:
  `BuildConfig.OPENFRAME_SHARED_HOST_URL` from `-PofSharedHostUrl`) is the native refresher's
  gateway. Empty in every committed config; the lanes pass it from
  `NEXT_PUBLIC_SHARED_HOST_URL`, which is therefore required even with `SKIP_WEB=1`.
- A **"Select Firebase config" build phase** swaps in
  `App/GoogleServices/{stage,dev}/GoogleService-Info.plist`, keyed off the `*-stage`/`*-dev`
  config-name suffix.
- **On iOS every lane bakes plain `com.openframe.app`** into the bundle even for stage/dev —
  ASWebAuthenticationSession intercepts the callback session-internally, so the baked scheme
  need not match `OPENFRAME_URL_SCHEME`. On **Android it MUST match** the intent-filter scheme.
  The frontend reads the baked value via `runtimeEnv.appScheme()` (both shells' callback
  scheme; desktop injects no override and takes the default).
- Shared schemes `App` / `App Stage` / `App Dev` are committed — CLI and CI builds need them.
- Release lanes: `scripts/build-{ios,android}-{prod,stage,dev}.sh`. Stage/dev go to
  TestFlight / Firebase App Distribution; see `docs/release-{ios,android}-stage.md` for the
  one-time ASC/APNs/App-Distribution setup and `docs/release-{ios,android}-prod.md` for the
  store-submission checklists.
  `ITSAppUsesNonExemptEncryption` is set in Info.plist so uploads skip the per-build
  export-compliance prompt.
- **Store lanes differ from the others.** `build-android-prod.sh` emits a **signed AAB**
  (`bundleProdRelease`) — Play rejects APKs and unsigned bundles, so it hard-fails when the
  `ANDROID_UPLOAD_*` keystore vars are absent rather than letting Gradle log-and-continue. Bump
  per upload with `VERSION_CODE=`/`VERSION_NAME=` (wired to `-PofVersionCode`/`-PofVersionName`).
  `build-ios-prod.sh` takes `BUILD_NUMBER=` and asserts the exported **.ipa**'s
  `aps-environment` is `production` (see the signing gotcha below).
- `aps-environment` comes from the per-configuration **`APS_ENVIRONMENT` build setting**
  (`development` in Debug\*, `production` in Release\*), which `App.entitlements` references.
  Don't hardcode it back — a `development` value ships a binary whose push silently dies.
- **The archive is dev-signed; only the export is distribution-signed.** This team uses
  **cloud-managed** signing — there is no Apple Distribution cert in the local keychain
  (`security find-identity -v -p codesigning` lists Apple Development only). So
  `xcodebuild archive` signs with the local Apple Development identity + the team
  *development* profile, and the archived `App.app` reads `aps-environment=development`,
  `get-task-allow=true`, **regardless of the Release configuration**. `-exportArchive
  -allowProvisioningUpdates` is what fetches the Cloud Managed Apple Distribution cert +
  "iOS Team Store Provisioning Profile" and re-signs — the exported `.ipa` reads
  `production` / `get-task-allow=false`. Verified on both lanes (prod + stage). Any
  entitlement assertion must therefore run on `build/<env>/DistributionSummary.plist` (or
  the ipa itself) **after** the export; the same check on the archive fails 100% of the
  time on a correct build.
- **iPhone-only**: `TARGETED_DEVICE_FAMILY = 1`. The console layout has never been validated
  at iPad width, and claiming iPad means Apple reviews it there.

**Firebase config files are all gitignored** — supplied out-of-band, see
`android/app/src/README.md`:

```
android/app/src/{prod,stage,dev}/google-services.json   # Gradle processGoogleServices
                                                        # validates each against its flavor
ios/App/App/GoogleService-Info.plist                    # prod
ios/App/App/GoogleServices/{stage,dev}/…                # swapped in by the build phase
```

`firebase/` is a gitignored staging dir for source exports. **Always map a config to its env
by BUNDLE_ID/package_name, never by folder name** — exports have arrived with prod↔stage
swapped.

## Gotchas (hard-won)

- **iOS 27 kills an app without the UIScene lifecycle at launch.** Built against the
  iOS 27 SDK (Xcode 27), an app with no `UIApplicationSceneManifest` traps in UIKit
  (`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`, `EXC_BREAKPOINT`
  ~75ms after launch) on every iOS 27 device. iOS 26 only logged "`UIScene` lifecycle
  will soon be required" and the iOS 26 SDK never tripped it, so 1.0.1 was fine and the
  first Xcode 27 store build (1.0.2, 2026102701, 2026-10-27) crashed for everyone on
  TestFlight. Hence `SceneDelegate`. Under scenes UIKit never calls the AppDelegate's
  `application(_:open:options:)`, `application(_:continue:…)`,
  `applicationDidBecomeActive`, `applicationWillResignActive`,
  `applicationDidEnterBackground` or `applicationWillEnterForeground` — URL/activity
  handling goes in the scene delegate, lifecycle observers use the
  `UIApplication.*Notification`s (`TokenLifecycle` already does), and the window is the
  scene's (plugins reach it through the bridge view). An iOS 26 simulator does not
  reproduce the crash: verify on an iOS 27 runtime.
- **SFSafariViewController never resigns the app active.** The in-app browser
  (`ExternalLinksPlugin`) covers the web view while the app stays in the foreground, and
  on the shell, foreground alone counts as attended (frontend
  `apps/web/src/lib/session-activity.ts`): anything arriving behind it would be auto-read
  and its push cancelled, unseen — a loss the Safari hand-off it replaced never had. So
  the plugin emits `@capacitor/app`'s `appStateChange` itself, the only foreground signal
  the bundles in the field listen to: `isActive: false` once the browser is actually
  presented, again after every activation while it is still up (`@capacitor/app` reports
  each one as active; its observer runs first, the re-send follows it), and `true` on
  Done. Android needs none of it: a full-screen Custom Tab stops `MainActivity`, which
  fires the real event. Foreground banners stay suppressed meanwhile
  (`presentationOptions: []`), so such a push lands silently and stays unread. A
  notification tap (`NotificationActions.forward`) and a link that opens the app
  (`capacitorOpenUniversalLink`) close the browser (`dismissBrowser()`) before the web deep-links to the item, which it would otherwise do
  behind it. Known gap: a web view reloaded while the browser is up (content process
  killed in the background) starts out active until the next activation or Done.
- **Simulator builds must be signed**: `CODE_SIGN_IDENTITY="-"`. Never
  `CODE_SIGNING_ALLOWED=NO` — unsigned sim apps fail `SecItemAdd` **silently**, so Keychain
  tokens don't persist across restarts.
- **Both tokens must be written together.** Reading two separately-gated items triggered
  **two** Face ID prompts on device; one combined blob ⇒ one prompt. So the frontend
  `token-store` always sends the full pair — a partial write would drop the other token.
  Enrollment change invalidates the item (`.biometryCurrentSet` /
  `setInvalidatedByBiometricEnrollment`) → `BIOMETRIC_INVALIDATED` → frontend force-relogins.
- **Biometric flows are device-only to verify.** The Simulator can enroll Face ID but won't
  exercise the gated Keychain/Keystore path fully.
- **Nothing shrinks the layout viewport when the keyboard opens — on iOS.** WKWebView keeps
  its frame (Capacitor's iOS core has no keyboard code at all), so `inset-0` / `100dvh` /
  `%` heights all keep reporting the full screen, and a bottom-anchored or viewport-centered
  overlay opens **fully behind** the keyboard. **Android is the opposite and must publish
  nothing**: Capacitor 8 registers `com.getcapacitor.plugin.SystemBars` unconditionally
  (`Bridge.registerAllPlugins`) and its window-insets listener pads the WebView's parent
  CoordinatorLayout by the `ime()` inset while the keyboard is up — both branches do (the
  WebView-140+ passthrough one, which this app takes via `viewportFit: 'cover'`, and the
  API-35+ one) — so the WebView, and with it the layout viewport, already shrinks by exactly
  the keyboard height. `resize: 'none'` does not prevent it: that is an iOS-only knob, and
  this is not the Keyboard plugin's `resizeOnFullScreen` (which defers to SystemBars when
  present). Publishing the inset on Android applied the keyboard TWICE — overlays subtract
  it from a `100dvh` that no longer contains it *and* shift `top` by another half — which is
  why modals opened squashed against the top of the screen (fixed in frontend
  `keyboard-inset.ts`, which publishes no inset on Android). The `ime()` inset spans the nav
  bar too — the IME window draws behind it — so the resized WebView also ends ABOVE the
  navigation band, and `--native-safe-bottom` has to go with it: frontend
  `setKeyboardCoversBottomInset` zeroes it from the same keyboard events for as long as the
  keyboard is up. That matters twice over: the layout root reserves the same band as
  `padding-bottom` (`max(--native-safe-bottom, --of-keyboard-inset)` in frontend
  `globals.css` — the app is edge-to-edge, so without it the whole in-layout tree ends
  BEHIND the navigation bar), and `MobileBottomActions` pads by it too. Left un-zeroed, both
  reserve a nav-bar-sized strip of dead space inside a WebView that has already shrunk. It
  routes through `native-shell.ts` because `initNativeChrome` republishes all four insets on
  every `resize`, and on Android the keyboard IS a resize. On iOS the height reaches CSS via
  `--of-keyboard-inset` (frontend `keyboard-inset.ts`), consumed by **three** layers: the
  core-lib overlay primitives (modal-v2/dialog/alert-dialog — viewport-`fixed`, so they
  escape the layout and pad themselves); the layout root
  (`html[data-shell="mobile"] .app-shell-root` in frontend `globals.css`), which absorbs it as `padding-bottom` so the
  whole in-layout tree — including the Mingo sheet and the ticket client chat — shrinks the
  way `adjustResize` would; and the core-lib Radix poppers, which feed it back as
  `collisionPadding` (`useViewportCollisionPadding`) because floating-ui takes its collision
  viewport from `visualViewport` and would otherwise place a search dropdown straight behind
  the keyboard its own field just raised. Anything bottom-anchored that is *none* of the
  three (a `fixed` bar of its own) is still uncovered. Keep `resize: 'none'`: `'native'`
  shrinks the WKWebView out from under the UIKit safe-area insets, floating the
  home-indicator band above the keyboard.
- **Attachment capture needs BOTH camera and microphone usage strings.** WKWebView's
  own file picker offers "Take Photo or Video" for any input accepting media, and iOS
  **terminates** the app the instant that reaches the camera without
  `NSCameraUsageDescription` — not an error, a crash. The video arm records audio, so
  `NSMicrophoneUsageDescription` is required for the same reason.
  `NativeFilesPlugin.pickFiles` offers the same option. Removing either key brings the
  crash back; remove the option from both pickers first if the permission is unwanted.
- **Leaving iOS element fullscreen breaks the safe areas, and no JS can fix it.** WebKit
  hands the WKWebView back with its scroll view's `contentInsetAdjustmentBehavior` reset
  from Capacitor's `.never` to `.automatic`, and nothing restores it until a rotation. The
  scroll view then insets the page by the safe area, so the **layout viewport** loses it
  (measured 874 → 770pt, iPhone 17 Pro / iOS 26.5) while `env()` and `getSafeAreaInsets`
  keep reporting the full inset — every `--native-safe-*` consumer pads a second time
  inside a viewport that already excludes the band, so the app comes back with a doubled
  top band and ~84pt of dead space at the bottom. Republishing insets from JS cannot help:
  the values are correct reads of a broken viewport. `MainViewController` KVOs
  `WKWebView.fullscreenState` (iOS 16+) and restores the configured behavior on
  `notInFullscreen`. WebKit ALSO strands the web view's own `safeAreaInsets` at its
  fullscreen container's values (bottom 34 → 42pt) and no public UIKit call recomputes
  them — not `layoutIfNeeded`, not a frame cycle, not `additionalSafeAreaInsets`, not
  remove/re-add — which is why `getSafeAreaInsets` measures the **window** instead. Both
  fullscreen entry points are affected: the walkthrough video's Mux player (media-chrome
  calls `requestFullscreen()`, since Capacitor sets `isElementFullscreenEnabled`) and the
  remote-desktop canvas. Raw `env(safe-area-inset-bottom)` — the core lib's floating
  walkthrough card — still reads the stranded 42 until a rotation; prefer
  `--native-safe-*`.
- **Nothing downloads from the WebView.** Neither shell has a download handler — Capacitor
  implements no `WKDownloadDelegate`/`didBecome download:` on iOS (its `decidePolicyFor`
  hands non-app top-level navs to `UIApplication.open`, which can't open `blob:`) and never
  calls `setDownloadListener` on Android. So `URL.createObjectURL` + `<a download>.click()`
  — the web idiom — **silently does nothing**: the click returns, no error is thrown, and no
  `catch`/toast ever fires, which is why it reads as "the button is dead". Verified on the
  simulator: `a.click()` returns clean, `window.open(blobUrl)` returns `null`, `data:` URLs
  likewise. A file fetched from a URL must go through `NativeFiles.downloadFile` (frontend
  `downloadFileToDevice`). Still on the broken idiom, all of them saving a locally-generated
  blob rather than a URL, so `downloadFile` cannot serve them as-is: core-lib
  `query-report-table/utils.ts` (CSV export), `devices/hooks/use-installer-files.ts`
  (installer files, through `saveBlobToDevice`), `lib/meshcentral/file-downloader.ts`.
  Fixing those needs a base64 `saveFile` method — written once, then removed as dead code
  when nothing called it.
- **Attachment uploads PUT straight to `storage.googleapis.com`** (presigned GCS URLs from
  `GcsPresignedUrlService`), so the bucket's CORS policy — not the gateway's — governs them,
  and it must name `capacitor://localhost` **and** `https://localhost` (Android) or every
  upload fails preflight. `NativeFiles.pickFiles` + `uploadFile` sidestep it by streaming
  from a native path, and ticket and knowledge base attachments route through them — the
  core-lib `FileUpload` dropzone takes a `pickFiles` override as of
  `@flamingo-stack/openframe-frontend-core` **0.0.532**. Device-verified: picker opens,
  photo upload succeeds. Three paths stay on the WebView: the device file-manager upload
  (`file-manager-container.tsx`, uploads over the MeshCentral WebSocket, not GCS), **KB
  inline article images** (`use-article-image-upload.ts`; the MarkdownEditor hands it a
  `File`, so it can't use `pickFiles`) and **Mingo chat files**
  (`mingo-attachment-uploader.ts`). The last two are presigned GCS `PUT`s from the WebView,
  so bucket CORS applies to them.
- **The WebView origin is `capacitor://localhost`** — the tenant gateway CORS must allow it
  (incl. **exposing** `Access-Token`/`Refresh-Token`) or the shell renders but every data
  call 401s. Cookies don't work cross-origin; bearer mode is mandatory. Configured on
  test-dev and prod; still required on any new/self-hosted gateway. **`/content/*` too** —
  the shell absolutizes Help Center + chat content calls to `{tenantHost}/content/*` (no
  Next server to proxy them).
- **A nav to an unprerendered path silently reloads the app at `/`.** Capacitor's
  `CapacitorRouter` maps **every** extensionless path to `basePath + "/index.html"` — the
  ROOT one, never the route's own. That's harmless in normal operation (the WebView only
  ever hard-loads `/`; everything after is a soft-nav fetching `.txt` RSC payloads, which
  have an extension and resolve), but it means the export bundle must contain a payload for
  every path the app navigates to. When one is missing, Next's soft-nav fails, falls back to
  a hard navigation, and gets the root shell back — no error, no 404 screen, the app just
  appears to restart. So `output: 'export'` + a `[slug]` route whose slugs are CMS content
  is unroutable here, and a placeholder `generateStaticParams` does **not** rescue it (it
  prerenders only the placeholder). Frontend `src/lib/ROUTES.md` encodes the rule — detail
  pages carry the id/slug as a query param on a prerendered path. This bit the Help Center
  guide + release detail routes, whose comments claimed "the native shell's SPA fallback"
  served real slugs; no such per-route fallback exists.
- **`@capacitor/network` on iOS fails SILENTLY into permanent-offline.** The plugin is not
  `NWPathMonitor` — it vendors Ashley Mills' `Reachability.swift` over
  `SCNetworkReachability`, and its `load()` wraps `try Network()` in a `do/catch` that only
  `CAPLog.print`s the failure, leaving `implementation` **nil**. From then on `getStatus`
  resolves `Network.Connection.unavailable` (`connected:false`) forever and
  `networkStatusChange` never fires, because the observer is attached inside the `try`.
  Frontend `connectivity.ts` checks a "down" with a request to the gateway, so this can show
  only before the first sign-in, while no tenant host is known. If the banner is stuck,
  check the device log for "Unable to start network monitor".
- **Some Android permissions come from plugins by manifest merge**, so they are in the built
  APK/AAB. `ACCESS_NETWORK_STATE` is also declared in the app manifest (the updater needs it).
  Likewise `androidx.work` (the notification actions) merges `RECEIVE_BOOT_COMPLETED`,
  `WAKE_LOCK` and `FOREGROUND_SERVICE`; `WAKE_LOCK` is now also declared in the app manifest,
  for `TokenLifecycle`'s wake lock.
- **Live-reload `server.url` must be removed before any shippable build.** The release lanes
  hard-fail if one is present.
- **SSO consent prompt name = `CFBundleName`**, not `CFBundleDisplayName`. The
  ASWebAuthenticationSession "'X' Wants to Use … to Sign In" alert reads `CFBundleName`; it's
  pinned to `OpenFrame` in Info.plist (was `$(PRODUCT_NAME)` = "App"). Don't change
  `PRODUCT_NAME`/`TARGET_NAME` — that renames the `.app`, executable, and scheme.
- **Android backup must stay off.** `SecureTokenStore` keeps its blob in a plain
  SharedPreferences file wrapped by a device-bound Keystore key, so any copy that lands on
  another device is permanently undecryptable — a restored user gets a broken auth state,
  not a clean logout. `allowBackup="false"` alone is not enough: on Android 12+ it does
  **not** stop device-to-device transfer, hence `res/xml/data_extraction_rules.xml`.
- **Android biometric OAEP** (`SecureTokenStore`): the gated-storage RSA wrap/unwrap must pin
  `OAEPParameterSpec` with **MGF1 = SHA-1 on BOTH sides**. A software-provider public-key
  wrap defaults to MGF1-SHA256 while the AndroidKeyStore private-key unwrap uses SHA-1, so
  `doFinal` throws `BadPaddingException` **after** the fingerprint prompt (gated read
  silently fails → user bounced to login, enabled-marker cleared). The bio key alias is
  versioned (`.bio.v2`); a device that enabled biometrics on an older build needs a clean
  reinstall.
- **`@capacitor/assets` source naming**: the splash logo is `assets/splash-logo.svg` /
  `openframe-symbol.svg` — NOT `logo.*` or `icon-*`, which are treated as **app-icon** sources
  and would regenerate the home-screen icon. Icon sources: `assets/icon-only.png` (opaque
  tile, **no alpha** — iOS rejects alpha in icons) + `icon-foreground/background.png`
  (Android adaptive).
- **Android launcher label is `title_activity_main`, not `app_name`** — the launcher shows the
  *activity* label, so per-flavor `android/app/src/{stage,dev}/res/values/strings.xml` must
  override both or the icon still reads "OpenFrame".
- **Android Studio stale variant**: with flavors there is no plain `debug` variant, only
  `devDebug`/`stageDebug`/`prodDebug`. Gradle Sync, then pick a flavored variant in Build
  Variants. The CLI (`assembleDevDebug`) is unaffected.
- **Generated files** — `capacitor.config.json`, `config.xml`, `CapApp-SPM/Package.swift`.
  Edit `capacitor.config.ts` instead; never hand-edit `Package.swift` (CLI-managed).
- **`DisableDeploy` stays on** (`cordova.preferences` in `capacitor.config.ts`, written into
  both `config.xml` by `cap sync`). Without it Capacitor boots the `serverBasePath` that its
  `WebView` plugin lets any page script persist (Android: any existing directory; iOS: one
  under `ionic_built_snapshots/`), so an XSS survives restarts — reproduced on the simulator
  2026-10-12. The OTA updater boots bundles through its own launch hook (`NativeUpdate`,
  `docs/ota.md`), never this path.

## Debugging on the simulator (autonomous loop)

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination 'platform=iOS Simulator,name=<booted>' CODE_SIGN_IDENTITY="-" build
xcrun simctl install booted <.app>
xcrun simctl launch --console-pty booted ai.openframe.mobile   # JS console + every JS→native call
xcrun simctl io booted screenshot f.png
```

**Always pass `-configuration` explicitly.** Without it xcodebuild takes the scheme's
*Launch* action config, and the shared `App` scheme currently has that set to `Debug-stage`
— so a bare `-scheme App` builds `ai.openframe.mobile.stage`, a **different bundle id** that
installs beside the prod app with its own empty Keychain. It looks like the session was
lost. Same trap in Xcode's Run button and `npx cap run ios`. Confirm what you built:
`/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" <.app>/Info.plist`, and check which
app the user actually signed into with `xcrun simctl get_app_container booted <id> data`.

**The simulator has no airplane mode** — it shares the host's network, so toggle the Mac's
Wi-Fi to exercise offline paths. `SCNetworkReachability` sees that.

Synthetic taps are impossible — inject JS probes into `ios/App/App/public/index.html` and
rebuild instead. WebView inspector: Safari → Develop.

## Docs

`docs/project-structure.md` (pipeline, committed-vs-generated) · `docs/using-native-apis.md`
(plugin pattern) · `docs/run-on-iphone.md` (device/simulator/signing/live-reload/env) ·
`docs/release-ios-prod.md` · `docs/release-android-prod.md` (store submission checklists) ·
`docs/release-ios-stage.md` · `docs/release-android-stage.md` · `docs/ota.md` (over-the-air
bundles: what a release publishes, how the shells take it, the shared cases, runbooks, signing keys).

**After structural changes** (new plugin, auth change, pipeline change, new platform), update
`docs/project-structure.md` and the matching section of this file in the same pull request.
