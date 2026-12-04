# Mobile Core

The Mobile Core module is the Android runtime shell for OpenFrame. It hosts the web application in Capacitor, supplies native authentication and file capabilities, manages secure tokens and refreshes, delivers actionable push notifications, and coordinates signed over-the-air web-bundle updates.

The implementation lives under [`apps/mobile/android/app/src/main/java/ai/openframe/mobile`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile). The Android shell deliberately mirrors the iOS native contracts so the shared frontend can use the same JavaScript-facing plugin names and behaviors.

## Module Structure

- **Application bootstrap:** `OpenFrameApplication` installs process-wide observers and notification channels.
- **Activity and bridge:** `MainActivity` registers local Capacitor plugins and selects the bundle that the WebView boots.
- **Native bridge plugins:** `NativeAuthPlugin`, `NativeFilesPlugin`, `ExternalLinksPlugin`, and `NativeUpdatePlugin` expose constrained Android capabilities to the web application.
- **Session and credentials:** `TokenLifecycle` serializes token custody, refreshes, host configuration, and WebView synchronization; `TokenPair` is the shared token representation.
- **Notifications:** `OpenFrameMessagingService`, `PushNotifications`, `NotificationActionReceiver`, and `NotificationActionWorker` render data-only FCM messages and execute approval, rejection, and reply actions without requiring a WebView.
- **Update pipeline:** `UpdateChecker` downloads and validates signed bundles using the OTA support types documented in [Mobile OTA](mobile-ota.md).
- **Verification:** Android instrumentation coverage is documented in [Mobile Tests](mobile-tests.md).

## Architecture Overview

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Activity["Main Activity"]
    App --> Lifecycle["Token Lifecycle"]
    App --> Notifications["Notification Channels"]
    Activity --> Bridge["Capacitor Bridge"]
    Bridge --> Auth["Native Auth Plugin"]
    Bridge --> Files["Native Files Plugin"]
    Bridge --> Links["External Links Plugin"]
    Bridge --> Updates["Native Update Plugin"]
    Auth --> Lifecycle
    Activity --> Boot["Boot Directory Selection"]
    Boot --> WebView["OpenFrame Web Bundle"]
    Lifecycle --> SecureStore["Secure Token Store"]
    Lifecycle --> Gateway["Shared Auth Gateway"]
    Fcm["Firebase Messaging Service"] --> Push["Push Notifications"]
    Push --> Receiver["Notification Action Receiver"]
    Receiver --> Worker["Notification Action Worker"]
    Worker --> Lifecycle
    Worker --> Tenant["Tenant GraphQL Gateway"]
    Updates --> Checker["Update Checker"]
    Checker --> Ota["Signed OTA Bundle"]
    Ota --> Boot
```

## Application Bootstrap and Bundle Selection

`OpenFrameApplication` is the process entry point. It initializes `TokenLifecycle`, installs foreground and background observers, initializes `NativeUpdate`, and creates the notification channels used for incoming pushes and quiet action outcomes. This initialization also supports processes started by Firebase or WorkManager where no `Activity` or Capacitor bridge exists.

`MainActivity` extends `BridgeActivity`. Before the bridge is initialized, it registers the four app-local plugins. It asks the update subsystem for a boot directory and, when an installed OTA bundle is available, sets Capacitor's server path to that directory. Otherwise, the APK assets remain the source of the WebView. A recreated activity preserves the bundle selected by the previous activity, while a fresh process evaluates the normal boot policy.

```mermaid
flowchart LR
    Launch["Activity Launch"] --> Register["Register Native Plugins"]
    Register --> Select["Select Boot Directory"]
    Select --> Pending{"Usable OTA Bundle?"}
    Pending -->|"Yes"| OtaPath["Set Capacitor Base Path"]
    Pending -->|"No"| ApkPath["Use APK Assets"]
    OtaPath --> Start["Initialize Bridge and WebView"]
    ApkPath --> Start
```

## Capacitor Native Plugins

### Native Auth Plugin

`NativeAuthPlugin` exposes the `NativeAuth` contract consumed by the shared frontend. Its responsibilities are intentionally divided between activity-bound UI work and the process-wide `TokenLifecycle`:

- `start` opens OAuth in a Chrome Custom Tab rather than a WebView. The callback uses `com.openframe.app://auth`, which returns through `MainActivity` and resolves the pending Capacitor call.
- A second simultaneous sign-in is rejected with `ALREADY_PRESENTING`; closing the Custom Tab without a callback produces `USER_CANCELED`.
- `exchangeTicket` accepts only HTTPS URLs whose normalized path is `/oauth/dev-exchange`, then performs a credential-free native request and reads token response headers.
- `getTokens`, `setTokens`, `clearTokens`, and `refreshTokens` delegate custody and refresh policy to `TokenLifecycle`.
- `setTenantHost` validates HTTPS origins and records the tenant and shared refresh hosts separately. The optional client bundle version participates in the client identity sent to native requests.
- Biometric methods use one shared `BiometricPrompt` executor. The lifecycle owns the encrypted store and epoch checks so a prompt that outlives sign-out or rotation cannot restore stale credentials.
- `getSafeAreaInsets` converts Android window and display-cutout insets into CSS-compatible values.

The plugin reports stable error categories such as `URL_NOT_ALLOWED`, `BIOMETRIC_CANCELED`, `BIOMETRIC_INVALIDATED`, `DEVICE_LOCKED`, and `NO_TOKENS`, allowing the frontend to distinguish retryable conditions from a signed-out session.

### Native Files Plugin

`NativeFilesPlugin` implements `NativeFiles` without moving file contents through the JavaScript bridge:

- `pickFiles` uses `ACTION_OPEN_DOCUMENT`, supports single or multiple selection, and copies each selected `content://` URI into an app-owned staging directory.
- `uploadFile` accepts only a staged path and streams it with a fixed-length PUT to the supplied presigned URL. The staged file is removed after a successful upload.
- `downloadFile` streams a response to the public Downloads collection on Android 10 and later. On older versions it stages the file and opens a share chooser.
- File names are reduced to one safe path component, MIME types are inferred conservatively, and all I/O runs on a single executor.

The staging-root check prevents JavaScript from turning upload or cleanup into arbitrary local-file access. The implementation also avoids storage permissions by relying on the system document provider and MediaStore.

### External Links Plugin

`ExternalLinksPlugin` intercepts HTTP and HTTPS links leaving the app origin. It first allows store hosts and URLs covered by Capacitor's navigation mask, then gives Android 11 and later a chance to open a verified or user-selected non-browser handler such as Teams or Zoom. Remaining web URLs open in a Custom Tab. Non-web schemes, store links, and app-origin URLs remain under system or Capacitor handling.

If no browser or Custom Tab provider exists, the plugin returns control to Capacitor's fallback behavior instead of trapping the navigation.

### Native Update Plugin

`NativeUpdatePlugin` exposes a narrow `NativeUpdate` contract:

- `notifyReady` records that the currently running bundle is ready.
- `getState` returns persisted update state.
- `check` asks the native updater to inspect the shared gateway and never treats an absent or rejected update as a JavaScript failure.
- `applyPending` switches the bridge to a verified pending directory or rejects with `NO_PENDING`.

The page supplies no arbitrary path, URL, or version to this plugin. Update source, verification keys, and bundle selection remain native decisions.

## Token Lifecycle and Session Custody

`TokenPair` is the canonical representation of the access and refresh halves. Empty strings become absent values, incoming pairs merge over the currently held pair, and serialization uses the same `accessToken` and `refreshToken` names for storage, bridge results, and `tokenUpdate` events.

`TokenLifecycle` is a process singleton backed by an application context. All custody operations execute on one scheduled executor, which provides a serialized state machine for:

1. Reading and caching the pair.
2. Writing login results and pending writes.
3. Tracking a session epoch so late refresh or biometric results cannot overwrite a newer session.
4. Holding or retrying callers after an uncertain refresh rotation.
5. Persisting tenant and shared origins.
6. Emitting the complete current pair to the WebView after rotation or session termination.

The refresh transport uses credential-free OkHttp clients: no cookies, no redirects, a one-shot JSON body, bounded timeouts, and a separate connection pool. This prevents WebView cookies from being silently preferred by the gateway and prevents OkHttp from replaying a POST behind the lifecycle's own retry policy.

### Refresh Outcomes

The `Code` component defines the bridge-visible taxonomy:

| Code | Meaning |
| --- | --- |
| `REFRESH_UNREACHED` | The request failed before it could reach the gateway and may be retried safely. |
| `REFRESH_UNKNOWN` | The request may have reached the gateway, but its result is unknown. |
| `REFRESH_ANSWERED_ERROR` | The gateway answered with a non-token error. |
| `REFRESH_HELD` | Callers are temporarily held while an uncertain rotation is settled. |
| `DEVICE_LOCKED` | The secure store is temporarily unavailable; the session is not treated as absent. |
| `BIOMETRIC_LOCKED` | The store is gated and the current process has not been unlocked. |
| `NO_HOST` | No valid shared refresh origin is configured. |
| `SESSION_REPLACED` | A refresh completed after login or sign-out changed custody. |

A successful rotation merges the returned headers or response cookies, writes the result using the current storage mode, and emits a `tokenUpdate`. A 401 clears custody and emits an empty pair. An uncertain response is not immediately retried with the same refresh token: the lifecycle applies a grace-period hold and schedules a bounded self-representation.

## Push Notifications and Background Actions

`OpenFrameMessagingService` subclasses the Capacitor Firebase messaging service so existing JavaScript token and notification events continue to work. It additionally handles data-only messages, retracts stale notification IDs, suppresses native banners while the app is foregrounded, and renders background messages through `PushNotifications`.

`PushNotifications` uses a stable `(tag, id)` identity derived from the notification ID. It creates a high-importance channel for incoming pushes and a quiet channel for progress and outcomes. Approval notifications receive approve and reject actions. Mingo reply notifications receive an inline reply when the process has an unlocked token pair.

When biometric login is enabled but the process has not been unlocked, actions open the app instead of attempting background credential access. Otherwise, action intents terminate in `NotificationActionReceiver`, which validates and trims payload data, fits it within WorkManager's input limit, replaces the notification with a progress state, and enqueues unique expedited work.

`NotificationActionWorker` performs the action without the WebView:

1. Ask `TokenLifecycle` for a fresh, already-held session without showing a biometric prompt.
2. Verify the notification recipient against the current access-token claim.
3. Use the learned tenant origin, never a URL supplied by notification data.
4. Validate identifiers against a restricted character set.
5. Send either `sendMessage` or `resolveApprovalRequest` to `/chat/graphql`.
6. Convert HTTP and GraphQL errors into one replacement notification, retaining retry buttons only for retryable failures.

Reply attempts use a small persistent ledger to avoid sending the same reply twice if WorkManager retries after the POST has already left the device. Server-supplied store URLs are accepted only for HTTPS or `market` schemes, with the published Play Store URL as fallback.

```mermaid
sequenceDiagram
    participant FCM as "FCM"
    participant Service as "Messaging Service"
    participant Tray as "Notification Tray"
    participant Receiver as "Action Receiver"
    participant Worker as "Action Worker"
    participant Auth as "Token Lifecycle"
    participant Gateway as "Tenant Gateway"
    FCM->>Service: Data-only push
    Service->>Tray: Render notification when backgrounded
    Tray->>Receiver: Approve, reject, or reply
    Receiver->>Tray: Replace buttons with progress
    Receiver->>Worker: Enqueue unique expedited work
    Worker->>Auth: Ensure fresh session
    Auth-->>Worker: Access token or outcome
    Worker->>Gateway: GraphQL mutation
    Gateway-->>Worker: Result or error code
    Worker->>Tray: Replace with outcome and optional retry
```

## Signed OTA Updates

`UpdateChecker` asks the compiled shared host for `/v0/api/assets/download?agent=mobile&file=mobile.json`. It uses no cookies or WebView credentials, requires HTTPS, bounds the manifest, and follows only HTTPS redirects. The manifest is verified by the [Mobile OTA](mobile-ota.md) support types before any bundle is downloaded.

The update pipeline is:

1. Validate the signed manifest envelope and canonical Base64 fields.
2. Resolve the compiled P-256 key by its short SHA-256-derived key ID.
3. Verify the strict DER ECDSA signature.
4. Validate semantic fields: format, semantic version, bridge level, positive size, lowercase SHA-256, and an HTTPS URL ending in the expected archive name.
5. Compare the advertised version and bridge level with the current native bridge.
6. Respect Data Saver before downloading the archive.
7. Stream the archive into staging while enforcing the signed size and digest.
8. Unpack into a directory and copy the built-in `window.__ENV` script into the new `index.html`.
9. Install the verified directory as pending; it boots on a later launch.

A content refusal marks that version bad so the same invalid release is not downloaded repeatedly. Staging is wiped before and after checks. The update path never trusts a URL or version supplied by the web page.

## Security Boundaries

- **Credential boundary:** Native refresh and notification requests use credential-free clients and explicit headers.
- **Origin boundary:** OAuth exchange, tenant hosts, shared hosts, update hosts, and external navigation each have separate validation rules.
- **File boundary:** JavaScript can upload only files staged by the native picker; staging names cannot escape their directories.
- **Bundle boundary:** Only signed, size- and digest-checked archives can become bootable WebView content.
- **Notification boundary:** Payload IDs are validated, open-ended fields are bounded, and recipient identity is checked against the current session.
- **Lifecycle boundary:** Session epochs prevent stale asynchronous results from restoring credentials after sign-out, replacement login, or rotation.
- **Lock-screen boundary:** Notification bodies are private on the lock screen, and action outcomes use a low-importance channel.

## Operational Behavior

The WebView is the interactive authority when the app is foregrounded. Native services remain useful when the app is stopped: token refresh can run without a bridge, notification actions can complete through WorkManager, and update checks can prepare a bundle for the next activity launch. When native state changes while the WebView is attached, `TokenLifecycle` sends a complete token pair through `tokenUpdate` so the frontend can converge on native custody.

For release and troubleshooting work, inspect native logs under the authentication, update, and notification log categories. A failed update check leaves the current bundle and state intact; a failed notification action replaces the spinner with a user-visible outcome; and a refresh uncertainty is held and retried according to its classified transport result rather than being treated as an immediate logout.

## Related Module Documentation

- [Mobile OTA](mobile-ota.md) covers manifest verification, key handling, environment injection, byte limits, and version rules.
- [Mobile Tests](mobile-tests.md) covers instrumentation and shared OTA test cases.
