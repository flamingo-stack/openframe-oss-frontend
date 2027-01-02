# How to Start a Remote Desktop Session

A technician opens a live, interactive screen-share with a managed device from the OpenFrame web app, so they can see and control that device to help its user. This task is performed by anyone with permission to manage remote sessions on the tenant.

## Prerequisites

- You can sign in to the OpenFrame web app and reach the **Devices** list.
- The device you want to connect to is enrolled and shows as reachable — check its **Devices** row or its **Device Details** page for its connection status.
- Your account has the **Remote sessions** management permission on this tenant. Without it, the **Remote Desktop** page shows an access message instead of the session ("RBAC" gate on the `Remote Desktop` layout) — if you land on that message, ask an administrator to grant the permission.
- You are on a desktop-sized browser window. Remote Desktop is not available in the mobile app shell, and on a narrow (phone-width) browser window the page shows a **"Remote desktop is not supported on mobile devices"** message instead of a session.
- If your tenant requires the end user's approval before a session starts (an "approval required" remote-access policy), the device's user must be available to respond to the request, since the session will not start without it.

## Steps

1. Open **Devices** from the main navigation and locate the device you want to control.
2. Open that device's **Device Details** page.
3. Choose **Remote Desktop** from the device's actions to navigate to its Remote Desktop page.
4. Wait while OpenFrame requests remote access for you: if your tenant's policy requires the end user to approve the connection, the page shows a **"Waiting for approval"** screen with a countdown until the request expires; if the policy allows the connection to start immediately, this step completes without any action from you.
5. If you see **"Waiting for approval"** and decide not to continue, select **Cancel Request** to leave the flow; otherwise wait for the user's response.
6. Once the session is approved, watch the remote screen appear in the session view, where the device's live display is streamed to your browser.
7. Use the floating session toolbar to control the session: open the display switcher (the monitor icon) if the device has more than one display, select **Apply Shortcut** to send a key combination (or **Manage Shortcuts** to edit your saved shortcuts), use the power icons to **Wake up**, **Sleep**, **Reboot**, or **Shut Down** the device, and toggle **Enable Input** or **Clipboard Sharing** from the same menu.
8. Select the fullscreen icon in the toolbar to expand the session to fullscreen, and select it again (or use the collapse icon) to return to the windowed view.
9. Select the chat icon in the toolbar, if present, to open **Session Chat** alongside the stream and exchange messages tied to this session; select it again to close the panel.
10. Select the settings icon in the toolbar to open **Remote Control Settings**, adjust **Quality**, **Scaling**, **Frame Rate**, **Invert Scroll Direction**, **Swap Mouse Buttons**, **Use Remote Keyboard Map**, or **Auto-hide Toolbar**, then select **Save Settings** to apply them or **Close** to discard changes.
11. When you are finished, end the session by navigating away from the page, using the device breadcrumb, or selecting **Back** — leaving the Remote Desktop page ends the session.

## Expected Result

- After your request is approved (or immediately, under a permissive policy), the device's live screen appears in the session view and the floating toolbar shows the device's name, the current display label, and the action icons described above.
- If the connection is lost or the session ends for another reason, the page shows one of these messages in place of the stream: **"The user ended the remote session"**, **"The remote session was ended"**, **"The remote session reached its time limit"**, **"The connection to the device was lost"**, **"The remote desktop never connected"**, or **"Remote access to this device was disabled"**.
- If another technician is already viewing the same session, the toolbar's viewers list shows who else is watching live.

## Troubleshooting

- **"Remote access disabled"** — the device's remote access policy does not allow remote connections. Select **Back to Device Details**; this cannot be bypassed from the session page.
- **"Remote access declined"** — the device's user declined your request, or (when the message explains that nobody could answer and the policy denies access in that case) nobody responded before the tenant's fallback rule denied it. Select **Back to Device Details**.
- **"No response"** — nobody answered the request on the device before it expired. Select **Retry** to send a new request.
- **"Device is busy"** — either another technician already has an active remote session on the device, or another technician's request is already awaiting approval. Wait and select **Retry**.
- **"Couldn't reach the device"** — the request could not be delivered; nothing was sent, so it is safe to select **Retry**.
- **"Request failed"** — an unexpected error occurred while requesting access; select **Retry**, or select **Back to Device Details** to leave.
- **"Remote desktop is not supported on mobile devices."** — shown on a phone-width browser window; use a desktop-sized window instead.
- If you land on an access-restricted message instead of the session, your account lacks the **Remote sessions** management permission; ask an administrator in your organization to grant it.
- The material available does not describe how to configure a device's remote access policy (which mode — immediate, notify-only, or approval-required — applies to it); that is set elsewhere and is outside the scope of this task.
