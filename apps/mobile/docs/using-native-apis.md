# Using a native API (example: push notifications)

**You write TypeScript, not Swift/Kotlin.** The pattern for every native feature is the
same:

1. `npm install` the plugin (it carries its own native code).
2. `npx cap sync` (wires that native code into the iOS/Android projects).
3. Flip any required **capability/entitlement** in Xcode (config, not code).
4. Call the plugin's **JS API** from your app.

You only write Swift/Java if a feature has no plugin (then you author a small custom
plugin, as `NativeFiles` is). **Biometric login + token storage are the
exception:** they're hand-rolled in the `NativeAuth` plugin (access-control-bound Keychain
/ Keystore), because the maintained biometric plugins do the insecure "boolean gate"
(`authenticate()` → `true` → read an *unprotected* token) instead of binding the token to
the biometric at the OS layer.

---

## Worked example — push notifications

Push is `@capacitor-firebase/messaging`: Firebase delivers to both platforms and brokers
APNs on iOS. Never add `@capacitor/push-notifications`; it was removed.

1. **Install + sync.** The plugin is in `package.json`; `npx cap sync` wires it in.
2. **iOS capability** (Xcode, config): **Push Notifications** (the `aps-environment`
   entitlement) and **Background Modes → Remote notifications**. Real tokens need the
   **paid** Apple Developer Program and a physical device.
3. **The JS** is `apps/web/src/lib/native-push.ts`. After sign-in, `NativePushInitializer`
   calls `initNativePush`, which asks permission, gets the FCM token, registers it with the
   backend and listens for a new token, an arriving push and a tap. Sign-out calls
   `unregisterNativePush()`.
4. **The native half.** The action buttons (approve, reject, reply) must work with no
   WebView running, so they are our own code: `NotificationActions.swift` on iOS;
   `OpenFrameMessagingService`, `PushNotifications`, `NotificationActionReceiver` and
   `NotificationActionWorker` on Android. `CLAUDE.md` has their rules.

### Test it on the simulator
```bash
npm run push:demo        # dev/push-sample.apns
npm run push:approval    # dev/push-approval.apns: Approve / Reject
npm run push:reply       # dev/push-reply.apns: Reply
```
A tap is routed by the payload's `type` and ids (`ticketId`, `dialogId`, …), not by a
route (`resolvePushNotificationAction`). `push-sample.apns` has no `type`, so its tap opens
the notifications page. Token delivery is device-only.

---

## The same pattern for other features

| Feature | Install | Capability/config | JS you call |
|---|---|---|---|
| Camera | `@capacitor/camera` | `Info.plist`: `NSCameraUsageDescription` | `Camera.getPhoto()` |
| Biometrics | *(none — hand-rolled in `NativeAuth`; see note above)* | `Info.plist`: `NSFaceIDUsageDescription` | `NativeAuth.enableBiometricLogin()` / `getTokens()` (prompts when gated) |
| Secure storage | `@aparajita/capacitor-secure-storage` | — | `SecureStorage.set/get()` |
| Deep links | `@capacitor/app` | Associated Domains (Universal Links) | `App.addListener('appUrlOpen', …)` |

Same four steps every time: install → sync → (maybe) a config toggle → call from TS.
