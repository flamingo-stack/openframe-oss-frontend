# How to Start a Remote Desktop or Remote Shell Session on a Device

This guide shows a technician how to open a live Remote Desktop (screen-share) or Remote Shell session on a managed device from the OpenFrame web console, including how to respond to an access request and end the session afterward.

## Prerequisites

- You are signed in to the OpenFrame web console and can open the **Devices** page.
- The device you want to connect to is enrolled and visible in the devices list (confirm it shows a connection to the remote-control tool on its device details page).
- The device is not already busy: a device with another technician's active remote session or a pending approval cannot be connected to until that session ends or the pending request resolves.
- If your tenant requires end-user approval for remote access, the end user on the target device must be available to respond to the access request on their screen, or the device's remote access policy must allow access without a prompt.
- Remote Desktop is a desktop-browser feature only; it is not available from the mobile app shell, and on a narrow (mobile-width) browser window the page shows a "Remote desktop is not supported on mobile devices" message instead of connecting.

## Steps

1. Open **Devices** in the OpenFrame web console and select the device you want to connect to, then open its **Device Details** page.
2. From the device's actions, choose **Remote Desktop** to start a screen-share session, or choose the remote shell action to start a command-line session. (The exact menu item or button used to launch each option is not shown in the available material.)
3. If your tenant's remote access policy requires approval, wait on the **Waiting for approval** screen while OpenFrame sends the request to the end user's screen; the screen shows a countdown until the request expires. Select **Cancel Request** if you need to stop waiting and leave the flow.
4. Once the end user approves (or the policy allows the connection to start automatically), the session view opens automatically — a black canvas with the live screen stream for Remote Desktop, or a terminal view with a device bar for Remote Shell.
5. For a Remote Desktop session, use the floating session toolbar to work with the session: switch the active display when the device has more than one monitor, open **Actions** for power options (**Wake up**, **Sleep**, **Reboot**, **Shut Down**) and keyboard shortcuts (**Apply Shortcut**, **Manage Shortcuts**), open **Settings** to adjust quality, scaling, frame rate, mouse and keyboard options, and toggle **Enter fullscreen**/**Exit fullscreen** as needed.
6. If a session chat is available, select the chat toggle in the toolbar to open **Open Chat** (shown as **Close Chat** once open) and exchange messages with the end user during the session; a dot on the toggle means a new message arrived while the panel was closed.
7. For a Remote Shell session, check the device bar at the top of the page for the device name and connection status while you work in the terminal.
8. When you are finished, end the session: in Remote Shell, select the **Disconnect** button in the device bar; in Remote Desktop, use the session's end-session control to close the connection (the exact button is not shown in the available material).

## Expected Result

- After approval (or for a policy that allows an immediate connection), the Remote Desktop page shows the live device screen inside a black canvas, with the floating toolbar showing the device name, current display, who else is watching the session, and the actions, chat, fullscreen, and settings icon buttons.
- The Remote Shell page shows a device bar with the device's name and subtitle, a live tunnel status indicator, and an active **Disconnect** button.
- If the remote access policy requires approval, you first see a **Waiting for approval** screen with the message "Sending the request to `<device name>`..." or "The request is on the user's screen - waiting for their answer." and a countdown reading "Expires in `m:ss`".
- After the session ends, for Remote Desktop one of the following messages is shown depending on how it ended: "The user ended the remote session", "The remote session was ended", "The remote session reached its time limit", "The connection to the device was lost", "The remote desktop never connected", or "Remote access to this device was disabled".

## Troubleshooting

- **"Remote access disabled" / "The remote access policy for this device does not allow remote connections."** — The device's remote access policy denies connections outright. Select **Back to Device Details** and check the device's remote access policy configuration.
- **"Remote access declined"** — The end user declined the request, shown as "The user declined your remote access request." If nobody could answer and the policy falls back to deny, the message instead reads "Nobody on `<device name>` could answer the request, and the remote access policy denies access in that case." There is no retry from this screen; go **Back to Device Details** and start a new request.
- **"No response" — "Nobody answered the request on `<device name>` before it expired."** — The approval request timed out. Select **Retry** to send a new request, or go **Back to Device Details**.
- **"Device is busy"** — Either "Another technician has an active remote session on `<device name>`. Try again once it ends." or "Another technician is waiting for approval on `<device name>`. Try again in a moment." Wait and select **Retry**.
- **"Couldn't reach the device" — "The request could not be delivered to `<device name>`. Nothing was sent, so it is safe to retry."** — Select **Retry**.
- **"Request failed"** — A generic failure with the underlying error message, or "Something went wrong while requesting access." if none is available. Select **Retry** or go **Back to Device Details**.
- **"Remote desktop is not supported on mobile devices."** — You opened Remote Desktop in a narrow (mobile-width) browser window; widen the window or use a desktop browser.
- **Settings will not save ("Connection Required" — "Please wait for the remote desktop connection to establish")** — You tried to save Remote Control Settings before the session finished connecting; wait for the connection to establish and try **Save Settings** again.

This document does not cover how remote access policies (approval-required, notify-only, silent, or deny) are configured for a device; that configuration is managed elsewhere and is outside what this material shows.
